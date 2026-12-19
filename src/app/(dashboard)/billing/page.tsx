import React from 'react';
import { getUserWorkspaces, getWorkspaceMembers } from '@/lib/actions/workspaces';
import { getBillingOverview } from '@/lib/actions/billing';
import BillingView from '@/components/billing/BillingView';

export const metadata = { title: 'Plans & Billing — ProjectHub' };

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ tx_ref?: string }>;
}) {
  const { tx_ref } = await searchParams;
  const { workspaces, activeWorkspaceId } = await getUserWorkspaces();
  const workspace = workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0];

  if (!workspace) {
    return <div className="p-8 text-center text-slate-400">No workspace found. Create or select a workspace first.</div>;
  }

  const [{ isOwner }, overview] = await Promise.all([
    getWorkspaceMembers(workspace.id),
    getBillingOverview(workspace.id),
  ]);

  return (
    <BillingView
      workspaceId={workspace.id}
      workspaceName={workspace.name}
      isOwner={isOwner}
      overview={overview}
      txRef={typeof tx_ref === 'string' ? tx_ref : undefined}
    />
  );
}
