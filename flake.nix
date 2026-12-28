{
  description = "sports.akl.run: Seattle's teams on one page. Astro, Nix, Bombadil, Cloudflare";

  nixConfig = {
    extra-substituters = [ "https://devenv.cachix.org" ];
    extra-trusted-public-keys = [ "devenv.cachix.org-1:w1cLUi8dv3hnoSPGAuibQv+f9TZLr6cv/Hm9XgU50cw=" ];
  };

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    devenv = {
      url = "github:cachix/devenv";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    flake-parts = {
      url = "github:hercules-ci/flake-parts";
      inputs.nixpkgs-lib.follows = "nixpkgs";
    };
    treefmt-nix = {
      url = "github:numtide/treefmt-nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs =
    inputs@{ flake-parts, devenv, ... }:
    flake-parts.lib.mkFlake { inherit inputs; } {
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "x86_64-darwin"
        "aarch64-darwin"
      ];

      imports = [
        inputs.treefmt-nix.flakeModule
        ./nix/checks.nix
        ./nix/bombadil.nix
        ./nix/treefmt.nix
      ];

      perSystem =
        {
          pkgs,
          self',
          config,
          ...
        }:
        let
          inherit (pkgs) lib;
          treefmtWrapper = config.treefmt.build.wrapper;
          # site.json names the site once; the package, the Worker and the Astro site all read it.
          site = builtins.fromJSON (builtins.readFile ./site.json);
          # Only what the build reads, so editing the README, CI or scripts does not rebuild the site.
          siteSrc = lib.fileset.toSource {
            root = ./.;
            fileset = lib.fileset.unions [
              ./package.json
              ./package-lock.json
              ./astro.config.mjs
              ./tsconfig.json
              ./vitest.config.ts
              ./site.json
              ./wrangler.jsonc
              ./src
              ./public
              ./tests
              ./data
              ./scripts/update.ts
              # A unit test checks what the refresh job may write.
              ./.github/workflows/refresh.yml
            ];
          };
          npmRoot = lib.fileset.toSource {
            root = ./.;
            fileset = lib.fileset.unions [
              ./package.json
              ./package-lock.json
            ];
          };
          npmBuild =
            {
              pname,
              buildPhase ? null,
              installPhase,
            }:
            pkgs.buildNpmPackage (
              {
                inherit pname installPhase;
                version = "0.1.0";
                src = siteSrc;
                # importNpmLock derives the dependency fetch from package-lock.json,
                # so there is no npmDepsHash to keep in sync.
                npmDeps = pkgs.importNpmLock { inherit npmRoot; };
                npmConfigHook = pkgs.importNpmLock.npmConfigHook;
                nodejs = pkgs.nodejs_24;
                env.ASTRO_TELEMETRY_DISABLED = "1";
              }
              // (if buildPhase == null then { } else { inherit buildPhase; })
            );
        in
        {
          # nix/checks.nix builds its checks with the same helper and reads the same site.json.
          _module.args = { inherit npmBuild site; };

          packages.default = npmBuild {
            pname = site.name;
            installPhase = ''
              runHook preInstall
              cp -r dist $out
              runHook postInstall
            '';
          };

          apps = {
            # Point this copy of the starter at a new site:
            #   nix run .#rename -- <name> <domain> "<Title>"
            rename = {
              type = "app";
              program = lib.getExe (
                pkgs.writeShellApplication {
                  name = "rename";
                  runtimeInputs = [ pkgs.python3 ];
                  text = ''python3 -I scripts/rename.py "$@"'';
                }
              );
            };

            # Deploy the assets-only Worker from a workstation, bypassing Workers Builds:
            # nix build -> dereference -> upload. Production is `trunk`; any other branch
            # uploads a version without promoting it. Needs CLOUDFLARE_API_TOKEN and
            # CLOUDFLARE_ACCOUNT_ID; Workers Builds needs neither.
            deploy = {
              type = "app";
              program = lib.getExe (
                pkgs.writeShellApplication {
                  name = "deploy";
                  runtimeInputs = [
                    pkgs.wrangler
                    pkgs.git
                    pkgs.coreutils
                  ];
                  text = ''
                    export WRANGLER_SEND_METRICS=false
                    src="''${1:-}"
                    if [ -z "$src" ]; then
                      if [ -e result ]; then src=result; elif [ -d dist ]; then src=dist; else
                        echo "error: no build found. Run 'nix build' or 'npm run build'." >&2; exit 1
                      fi
                    fi
                    [ -f "$src/index.html" ] || { echo "error: $src/index.html not found" >&2; exit 1; }
                    [ -f wrangler.jsonc ] || { echo "error: run from the repo root" >&2; exit 1; }
                    : "''${CLOUDFLARE_API_TOKEN:?set CLOUDFLARE_API_TOKEN (Workers Scripts:Edit)}"
                    : "''${CLOUDFLARE_ACCOUNT_ID:?set CLOUDFLARE_ACCOUNT_ID}"

                    work=$(mktemp -d)
                    trap 'rm -rf "$work"' EXIT
                    cp -rL "$src" "$work/dist"
                    chmod -R u+w "$work/dist"
                    cp wrangler.jsonc "$work/"

                    branch=$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo detached)
                    commit=$(git rev-parse --short=12 HEAD 2>/dev/null || echo unknown)
                    cd "$work"
                    if [ "$branch" = trunk ]; then
                      echo "deploying $src -> Worker ${site.name} ($branch@$commit)"
                      wrangler deploy --message "$branch@$commit"
                    else
                      echo "uploading $src as a version of ${site.name}, not promoted ($branch@$commit)"
                      wrangler versions upload --message "$branch@$commit"
                    fi
                  '';
                }
              );
            };
          };

          devShells.default = devenv.lib.mkShell {
            inherit inputs pkgs;
            modules = [
              (
                { pkgs, ... }:
                {
                  languages.javascript = {
                    enable = true;
                    package = pkgs.nodejs_24;
                    npm.enable = true;
                    npm.install.enable = true;
                  };
                  packages = [
                    pkgs.python3
                    pkgs.jujutsu
                  ];

                  # Bombadil drives this Chromium. nixpkgs builds Chromium for Linux
                  # only, and the browser properties are run on Linux only.
                  env = lib.optionalAttrs pkgs.stdenv.hostPlatform.isLinux {
                    CHROME = lib.getExe pkgs.chromium;
                  };

                  git-hooks.hooks.treefmt = {
                    enable = true;
                    package = treefmtWrapper;
                  };

                  scripts.dev.exec = "npm run dev";
                  scripts.build.exec = "npm run build";
                  scripts.check-site.exec = "npm run build && python3 scripts/check-site.py dist";
                  scripts.test-browser.exec =
                    if pkgs.stdenv.hostPlatform.isLinux then
                      "npm run build && npm run test:bombadil"
                    else
                      "echo 'test-browser: Bombadil runs on Linux only (nix flake check runs it there).' >&2; exit 1";
                  scripts.check-deploy.exec = "python3 scripts/check-deploy.py \"$@\"";

                  enterShell = ''
                    echo "${site.domain} dev environment"
                    echo "  dev          - Astro dev server"
                    echo "  build        - build the site to dist/"
                    echo "  check-site   - build, then check links, headings and text slips"
                    echo "  test-browser - build, then run the Bombadil browser properties"
                    echo "  node scripts/update.ts - refresh data/ from Wikipedia"
                    echo "  check-deploy - check headers, robots and the 404 page on ${site.domain}"
                  ''
                  + lib.optionalString (!pkgs.stdenv.hostPlatform.isLinux) ''
                    echo "  (Bombadil runs on Linux only: test-browser is off here)"
                  '';
                }
              )
            ];
          };

          checks.build = self'.packages.default;

          checks.astro-check = npmBuild {
            pname = "${site.name}-astro-check";
            buildPhase = ''
              runHook preBuild
              npm run check
              runHook postBuild
            '';
            installPhase = ''
              runHook preInstall
              touch $out
              runHook postInstall
            '';
          };
        };
    };
}
