// The site's identity, from site.json at the repo root. Edit it with `nix run .#rename`.
import site from "../../site.json";

export interface Site {
  /** Worker and package name: lowercase letters, digits and hyphens. */
  name: string;
  /** Production host, no scheme: "example.akl.run". */
  domain: string;
  /** Shown in the header and after each page title. */
  title: string;
  /** Default meta description. */
  description: string;
  /** false: noindex everywhere, robots.txt disallows all, no sitemap. checks.noindex holds you to it. */
  listed: boolean;
  /** true once Cloudflare serves the domain: turns on the Deploy check workflow. */
  deployed: boolean;
}

export const SITE: Site = site;
export const ORIGIN = `https://${SITE.domain}`;
