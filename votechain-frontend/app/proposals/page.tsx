"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ethers } from "ethers";
import { VoteChainABI } from "@/abi/VoteChainABI";
import { VoteChainAddresses } from "@/abi/VoteChainAddresses";

interface ProposalInfo {
  id: number;
  proposalTitle: string;
  proposalDesc: string;
  choices: string[];
  launchTime: number;
  closeTime: number;
  resultsRevealed: boolean;
  creator: string;
  status: number;
}

export default function ProposalsPage() {
  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null);
  const [chainId, setChainId] = useState<number | undefined>();
  const [count, setCount] = useState(0);
  const [items, setItems] = useState<ProposalInfo[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const contract = useMemo(() => {
    if (!provider || !chainId) return null;
    const addr = (VoteChainAddresses as any)[String(chainId)]?.address;
    if (!addr) return null;
    return new ethers.Contract(addr, VoteChainABI.abi, provider);
  }, [provider, chainId]);

  useEffect(() => {
    (async () => {
      if (!window?.ethereum) return;
      const bp = new ethers.BrowserProvider(window.ethereum);
      setProvider(bp);
      const net = await bp.getNetwork();
      setChainId(Number(net.chainId));
    })();
  }, []);

  useEffect(() => {
    (async () => {
      if (!contract) return;
      setIsLoading(true);
      try {
        const c = Number(await (contract as any).getTotalProposals());
        setCount(c);
        const arr: ProposalInfo[] = [];
        for (let i = 1; i <= c; i++) {
          const [proposalTitle, proposalDesc, choices, launchTime, closeTime, resultsRevealed, creator] = await (contract as any).getProposalInfo(i);
          const status = await (contract as any).getProposalStatus?.(i) ?? 0;
          arr.push({
            id: i,
            proposalTitle,
            proposalDesc,
            choices,
            launchTime: Number(launchTime),
            closeTime: Number(closeTime),
            resultsRevealed,
            creator,
            status: Number(status)
          });
        }
        arr.reverse();
        setItems(arr);
      } catch (e) {
        console.error(e);
      } finally {
        setIsLoading(false);
      }
    })();
  }, [contract]);

  const formatTime = (t: number) => new Date(t * 1000).toLocaleString('en-US');
  const timeLeft = (end: number) => {
    const now = Math.floor(Date.now()/1000);
    const r = end - now; if (r<=0) return "Ended";
    const d = Math.floor(r/86400); const h = Math.floor((r%86400)/3600); const m = Math.floor((r%3600)/60);
    if (d>0) return `${d}d ${h}h`; if (h>0) return `${h}h ${m}m`; return `${m}m`;
  };

  if (isLoading) return (
    <div className="flex items-center justify-center py-16"><div className="text-gray-600">Loading...</div></div>
  );

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h1 className="heading mb-2">Proposals</h1>
        <p className="text-gray-600">Total {count}</p>
      </div>

      {count === 0 ? (
        <div className="surface p-10 text-center">
          <div className="text-gray-600">No proposals yet. Create the first one.</div>
          <div className="mt-4"><Link href="/create" className="btn-primary">Create Proposal</Link></div>
        </div>
      ) : (
        <div className="grid gap-6">
          {items.map(p => (
            <div key={p.id} className="surface p-6">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <Link href={`/proposals/detail?id=${p.id}`} className="text-xl font-semibold text-brand-700 hover:underline">{p.proposalTitle}</Link>
                    <span className="badge">{p.status===1?`Left ${timeLeft(p.closeTime)}`: p.status===0? 'Not started' : p.status>=2? 'Ended' : '—'}</span>
                  </div>
                  {p.proposalDesc && <p className="text-gray-600 mb-3 line-clamp-2">{p.proposalDesc}</p>}
                  <div className="flex flex-wrap gap-3 text-sm text-gray-500">
                    <span>Ends at {formatTime(p.closeTime)}</span>
                    <span>Options {p.choices.length}</span>
                    <span className="font-mono">Creator {p.creator.slice(0,6)}...{p.creator.slice(-4)}</span>
                  </div>
                </div>
                <div className="ml-4 flex flex-col gap-2">
                  <Link href={`/proposals/detail?id=${p.id}`} className="btn-outline px-4 py-2 text-sm">Details</Link>
                  {p.status>=2 && <Link href={`/results/detail?id=${p.id}`} className="btn-primary px-4 py-2 text-sm">Results</Link>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
