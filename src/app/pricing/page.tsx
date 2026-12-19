import React from 'react';
import PricingSection from '@/components/pricing/PricingSection';
import { createClient } from '@/lib/supabase/server';
import { loadTiers } from '@/lib/billing/subscriptions';

export const metadata = {
  title: 'Pricing — ProjectHub',
  description: 'Free for up to two members. Team plans for 3-5, 6-10 and 11+ members.',
};

export default async function PricingPage() {
  const tiers = await loadTiers(await createClient());
  return <PricingSection standalone tiers={tiers} />;
}
