{
  perSystem =
    {
      pkgs,
      lib,
      self',
      npmBuild,
      site,
      ...
    }:
    let
      scripts = lib.fileset.toSource {
        root = ./..;
        fileset = lib.fileset.unions [
          ./../scripts
          ./../site.json
          ./../wrangler.jsonc
          ./../package.json
          ./../package-lock.json
        ];
      };
    in
    {
      # Unit tests (vitest) against the locked deps; no network needed.
      checks.unit = npmBuild {
        pname = "${site.name}-unit";
        buildPhase = ''
          runHook preBuild
          export CI=1
          npm test
          runHook postBuild
        '';
        installPhase = ''
          runHook preInstall
          touch $out
          runHook postInstall
        '';
      };

      # site.json, wrangler.jsonc and package.json agree on the name, and
      # `nix run .#rename` works on a fresh copy.
      checks.names = pkgs.runCommand "names" { nativeBuildInputs = [ pkgs.python3 ]; } ''
        cp -r ${scripts} src && chmod -R u+w src && cd src
        python3 -I scripts/rename.py --check
        python3 -I scripts/rename.py demo-site demo.example.org "Demo site"
        python3 -I scripts/rename.py --check
        grep -q '"name": "demo-site"' wrangler.jsonc
        echo ok > $out
      '';

      # Every same-site link and #fragment in the built site resolves, every page has a title
      # and one h1 and links the sources page, and no page shows "undefined" or "NaN".
      checks.site-links = pkgs.runCommand "site-links" { nativeBuildInputs = [ pkgs.python3 ]; } ''
        python3 -I ${./../scripts/check-site.py} ${self'.packages.default}
        echo ok > $out
      '';

      # Text colours in every part meet WCAG AA contrast.
      checks.contrast = pkgs.runCommand "contrast" { nativeBuildInputs = [ pkgs.python3 ]; } ''
        mkdir scripts src
        cp ${./../scripts/check-contrast.py} scripts/check-contrast.py
        cp -r ${./../src/styles} src/styles
        python3 -I scripts/check-contrast.py
        echo ok > $out
      '';

      # The CSP forbids inline script and style, and the browser blocks them
      # silently: turn that into a build failure.
      checks.csp-output = pkgs.runCommand "csp-output" { } ''
        set -euo pipefail
        site=${self'.packages.default}
        status=0
        for f in $(find "$site" -name '*.html'); do
          if grep -q '<style' "$f"; then echo "csp-output: <style> in $f" >&2; status=1; fi
          if grep -q ' style=' "$f"; then echo "csp-output: style= in $f" >&2; status=1; fi
          if grep -oE '<script[^>]*>' "$f" | grep -v 'application/ld+json' | grep -vq ' src='; then
            echo "csp-output: inline <script> in $f" >&2; status=1
          fi
          if grep -qE ' on[a-z]+=' "$f"; then echo "csp-output: inline event handler in $f" >&2; status=1; fi
        done
        [ "$status" -eq 0 ]
        echo ok > $out
      '';

      # The robots story matches site.json "listed". Unlisted (the default): every page says
      # noindex, robots.txt disallows everything, the headers say it again, there is no sitemap and
      # no mail address. Listed: none of the noindex signals is left behind.
      checks.noindex = pkgs.runCommand "noindex" { } (
        ''
          set -euo pipefail
          site=${self'.packages.default}
          status=0
        ''
        + (
          if site.listed then
            ''
              if grep -rlq 'name="robots" content="noindex' "$site" --include='*.html'; then echo "noindex: listed site has a noindex page" >&2; status=1; fi
              if grep -qx 'Disallow: /' "$site/robots.txt"; then echo "noindex: listed site's robots.txt disallows /" >&2; status=1; fi
              if grep -q 'X-Robots-Tag' "$site/_headers"; then echo "noindex: listed site still sends X-Robots-Tag" >&2; status=1; fi
            ''
          else
            ''
              for f in $(find "$site" -name '*.html'); do
                grep -q '<meta name="robots" content="noindex, nofollow' "$f" || { echo "noindex: no robots meta in $f" >&2; status=1; }
              done
              grep -qx 'Disallow: /' "$site/robots.txt" || { echo "noindex: robots.txt does not disallow /" >&2; status=1; }
              grep -q 'X-Robots-Tag: noindex, nofollow' "$site/_headers" || { echo "noindex: no X-Robots-Tag header" >&2; status=1; }
              if find "$site" -name 'sitemap*' | grep -q .; then echo "noindex: sitemap present" >&2; status=1; fi
              if grep -rIqE --exclude='OFL-*.txt' '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}' "$site"; then echo "noindex: mail address in output" >&2; status=1; fi
            ''
        )
        + ''
          [ "$status" -eq 0 ]
          echo ok > $out
        ''
      );
    };
}
