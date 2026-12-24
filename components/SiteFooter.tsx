import Link from 'next/link';
import { Cloud } from 'lucide-react';

const links = [
  { href: '/privacy-policy', label: 'Privacy Policy' },
  { href: '/terms', label: 'Terms & Conditions' },
  { href: '/refund-policy', label: 'Refund Policy' },
  { href: '/contact', label: 'Contact Us' },
  { href: '/status', label: 'System Status' },
];

export default function SiteFooter() {
  return (
    <footer className="border-t border-white/10 bg-[#080b12]">
      <div className="mx-auto flex max-w-7xl flex-col gap-8 px-6 py-10 md:flex-row md:items-center md:justify-between">
        <div>
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-white">
            <Cloud className="h-4 w-4 text-cyan-300" />
            CrunchWebServices
          </Link>
          <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-500">
            Cloud and web services with transparent, usage-based billing.
          </p>
        </div>
        <nav aria-label="Company and legal" className="flex flex-wrap gap-x-6 gap-y-3">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-xs text-slate-400 transition-colors hover:text-cyan-300"
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <p className="text-xs text-slate-600">© {new Date().getFullYear()} CrunchWebServices</p>
      </div>
    </footer>
  );
}
