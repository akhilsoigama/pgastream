"use client";

import Link from "next/link";

interface FooterLink {
  label: string;
  href: string;
  external?: boolean;
}

const footerGroups: Array<{ heading: string; links: FooterLink[] }> = [
  {
    heading: "PgaStream",
    links: [
      { label: "Home", href: "#home" },
      { label: "Top Picks", href: "#top-picks" },
      { label: "Live Sports", href: "#live-sports" },
      { label: "Plans", href: "#plans" },
    ],
  },
  {
    heading: "Account",
    links: [
      { label: "My Space (Sign in)", href: "/login" },
      { label: "Create Account", href: "/signup" },
      { label: "Email OTP Verify", href: "/signup" },
    ],
  },
  {
    heading: "Architecture",
    links: [
      { label: "Adaptive HLS (4K)", href: "#plans" },
      { label: "Redis Edge Cache", href: "#top-picks" },
      { label: "Argon2id + JWT Auth", href: "/login" },
    ],
  },
  {
    heading: "Developer",
    links: [
      { label: "Swagger API Docs", href: "http://localhost:3000/docs", external: true },
      { label: "Health Probe", href: "http://localhost:3000/health", external: true },
    ],
  },
];

export default function Footer() {
  return (
    <footer className="border-t border-white/10 bg-[#0f1014] px-5 py-12 text-xs text-[#8f98b2] md:pl-24 md:pr-10">
      <div className="mx-auto max-w-7xl">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {footerGroups.map((group) => (
            <div key={group.heading}>
              <h3 className="text-sm font-semibold text-white">{group.heading}</h3>
              <ul className="mt-3.5 space-y-2.5">
                {group.links.map((item) => (
                  <li key={item.label}>
                    {item.external ? (
                      <a
                        href={item.href}
                        target="_blank"
                        rel="noreferrer"
                        className="transition-colors hover:text-white"
                      >
                        {item.label}
                      </a>
                    ) : (
                      <Link href={item.href} className="transition-colors hover:text-white">
                        {item.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-white/10 pt-6 sm:flex-row sm:items-center">
          <p>© 2026 PgaStream. All Rights Reserved.</p>
          <div className="flex items-center gap-4 text-[11px]">
            <span>Terms Of Use</span>
            <span>Privacy Policy</span>
            <span className="inline-flex items-center gap-1.5 text-emerald-400">
              <span className="size-1.5 rounded-full bg-emerald-400" />
              All Systems Operational
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
