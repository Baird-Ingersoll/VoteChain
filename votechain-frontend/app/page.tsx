"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ethers } from "ethers";
import { VoteChainABI } from "@/abi/VoteChainABI";
import { VoteChainAddresses } from "@/abi/VoteChainAddresses";

export default function Home() {
  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null);
  const [chainId, setChainId] = useState<number | undefined>();
  const [account, setAccount] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);

  useEffect(() => {
    (async () => {
      if (!window?.ethereum) return;
      try {
        const bp = new ethers.BrowserProvider(window.ethereum);
        setProvider(bp);
        const net = await bp.getNetwork();
        setChainId(Number(net.chainId));
        try {
          const accounts = await window.ethereum.request({ method: 'eth_accounts' });
          if (accounts?.length) setAccount(accounts[0]);
        } catch {}
      } catch {}
    })();
  }, []);

  const connect = async () => {
    if (!window?.ethereum) return;
    setIsConnecting(true);
    try {
      try {
        await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x7a69' }] });
      } catch (e: any) {
        if (e?.code === 4902) {
          await window.ethereum.request({
            method: 'wallet_addEthereumChain',
            params: [{
              chainId: '0x7a69',
              chainName: 'Hardhat Local',
              nativeCurrency: { name: 'Ethereum', symbol: 'ETH', decimals: 18 },
              rpcUrls: ['http://127.0.0.1:8545']
            }]
          });
        }
      }
      const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
      setAccount(accounts[0]);
      const bp = new ethers.BrowserProvider(window.ethereum);
      setProvider(bp);
      const net = await bp.getNetwork();
      setChainId(Number(net.chainId));
    } finally {
      setIsConnecting(false);
    }
  };

  const contract = useMemo(() => {
    if (!provider || !chainId) return null;
    const addr = (VoteChainAddresses as any)[String(chainId)]?.address;
    if (!addr) return null;
    return new ethers.Contract(addr, VoteChainABI.abi, provider);
  }, [provider, chainId]);

  const isDeployed = !!contract && (contract as any).target !== ethers.ZeroAddress;

  return (
    <div className="relative">
      <div className="absolute inset-0 bg-gradient-to-br from-brand-100 via-white to-accent-100 -z-10" />

      <section className="max-w-6xl mx-auto px-6 pt-16 pb-10">
        <div className="grid md:grid-cols-2 gap-10 items-center">
          <div>
            <h1 className="heading mb-4">VoteChain</h1>
            <p className="text-gray-600 text-lg leading-7 mb-8">
              Next‑gen private voting on FHEVM. End‑to‑end encrypted ballots, verifiable results, and a modern UI.
            </p>
            {!account ? (
              <button className="btn-primary" onClick={connect} disabled={isConnecting}>
                {isConnecting ? "Connecting..." : "Connect Wallet"}
              </button>
            ) : (
              <div className="flex items-center gap-3">
                <span className="badge">Network: {chainId ?? '-'}</span>
                <span className="badge">{account.slice(0,6)}...{account.slice(-4)}</span>
              </div>
            )}
            {account && isDeployed && (
              <div className="mt-8 flex gap-4 flex-wrap">
                <Link href="/create" className="btn-primary">Create Proposal</Link>
                <Link href="/proposals" className="btn-outline">Browse Proposals</Link>
                <Link href="/analytics" className="btn-outline">Analytics</Link>
              </div>
            )}
          </div>

          <div className="surface p-8 animate-float">
            <div className="grid grid-cols-3 gap-4">
              <div className="surface p-6 text-center">
                <div className="text-3xl font-extrabold text-brand-700">Privacy</div>
                <div className="text-gray-500 mt-2 text-sm">Homomorphic encryption keeps ballots private</div>
              </div>
              <div className="surface p-6 text-center">
                <div className="text-3xl font-extrabold text-brand-700">Transparency</div>
                <div className="text-gray-500 mt-2 text-sm">On‑chain process, independently verifiable</div>
              </div>
              <div className="surface p-6 text-center">
                <div className="text-3xl font-extrabold text-brand-700">Elegance</div>
                <div className="text-gray-500 mt-2 text-sm">A clean, modern UI experience</div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}


