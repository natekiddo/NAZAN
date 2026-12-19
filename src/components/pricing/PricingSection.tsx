'use client';

import Link from 'next/link';
import { ArrowRight, Check, Moon, Sun } from 'lucide-react';
import BrandMark from '@/components/brand/BrandMark';
import { useState } from 'react';
import { useTheme } from '@/context/ThemeContext';
import { Currency, PlanTier, DEFAULT_TIERS, formatMoney } from '@/lib/billing/pricing';

export default function PricingSection({ standalone = false, tiers = DEFAULT_TIERS }: { standalone?: boolean; tiers?: PlanTier[] }) {
  const { theme, toggleTheme } = useTheme();
  const [currency, setCurrency] = useState<Currency>('ETB');

  return (
    <main className="pricing-showcase min-h-screen overflow-hidden bg-[var(--background)] px-4 pb-14 pt-5 text-[var(--foreground)] sm:px-6 sm:pt-8">
      <div className="mx-auto max-w-6xl">
        <nav aria-label="Pricing navigation" className="pricing-nav mx-auto flex w-fit items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--card)] p-1.5">
          <Link href="/" aria-label="ProjectHub home" className="flex h-8 items-center gap-2 rounded-full px-2.5 text-xs font-semibold"><BrandMark size={21} /><span className="hidden sm:inline">ProjectHub</span></Link>
          {standalone && <><Link href="/#features" className="pricing-nav-link">Features</Link><Link href="/#faq" className="pricing-nav-link">FAQ</Link></>}
          <span aria-current="page" className="pricing-nav-current">Pricing</span>
          <button type="button" onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} className="pricing-theme-toggle">{theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}</button>
          <Link href="/login" className="pricing-nav-link">Sign in</Link>
          <Link href="/signup" className="pricing-nav-cta">Get started</Link>
        </nav>

        <div className="pricing-title-wrap" aria-hidden="true"><h1 className="pricing-display-title">Pricing</h1></div>
        <div className="mx-auto mt-2 flex w-fit rounded-full border border-[var(--border)] bg-[var(--card)] p-1 text-xs font-semibold">
          {(['ETB', 'USD'] as Currency[]).map((c) => (
            <button key={c} type="button" onClick={() => setCurrency(c)} aria-pressed={currency === c}
              className={`rounded-full px-4 py-1.5 ${currency === c ? 'bg-[var(--foreground)] text-[var(--background)]' : ''}`}>
              {c === 'ETB' ? 'Birr (ETB)' : 'Dollar (USD)'}
            </button>
          ))}
        </div>
        <div className="pricing-cards relative z-10 mx-auto mt-6 grid max-w-6xl gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {tiers.map((tier) => {
            const isFree = tier.pricing_model === 'free';
            const unit = currency === 'ETB' ? tier.price_etb : tier.price_usd;
            const members = tier.max_members === null ? `${tier.min_members}+ members` : tier.min_members === 1 ? `1-${tier.max_members} members` : `${tier.min_members}-${tier.max_members} members`;
            return (
              <section key={tier.code} className={`pricing-showcase-card ${tier.code === 'team_medium' ? 'pricing-showcase-featured' : ''}`}>
                <p className="pricing-card-kicker">{members}</p>
                <h2 className="pricing-tier">{tier.name}</h2>
                <p className="pricing-card-copy">
                  {isFree ? 'Free' : formatMoney(unit, currency)}
                  {!isFree && (tier.pricing_model === 'per_member' ? ' per member / month' : ' per workspace / month')}
                </p>
                <div className="pricing-card-rule" />
                <p className="pricing-inclusion"><Check size={15} /> Projects, tasks, and work sessions</p>
                {!isFree && <p className="pricing-inclusion"><Check size={15} /> Team roles and permissions</p>}
                <Link href={isFree ? '/signup' : '/login?next=/billing'} className={`pricing-action ${isFree ? 'pricing-action-dark' : 'pricing-action-outline'}`}>
                  {isFree ? 'Get started free' : 'Choose plan'} <ArrowRight size={15} />
                </Link>
              </section>
            );
          })}
        </div>
        <p className="mt-5 text-center text-[10px] text-[var(--muted-foreground)]">Paid plans are billed monthly. Pay with Chapa (Telebirr, cards and more).</p>
      </div>
    </main>
  );
}
