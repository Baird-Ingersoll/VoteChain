"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ethers } from "ethers";
import dynamic from "next/dynamic";
const loadMock = () => import("@/fhevm/internal/mock/fhevmMock");

import { VoteChainABI } from "@/abi/VoteChainABI";
import { VoteChainAddresses } from "@/abi/VoteChainAddresses";
import { GenericStringInMemoryStorage } from "@/fhevm/GenericStringStorage";
import { FhevmDecryptionSignature } from "@/fhevm/FhevmDecryptionSignature";

function Content() {
  const params = useSearchParams();
  const idParam = params?.get("id");
  const id = idParam ? Number(idParam) : 0;

  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null);
  const [signer, setSigner] = useState<ethers.JsonRpcSigner | null>(null);
  const [chainId, setChainId] = useState<number | undefined>();
  const [info, setInfo] = useState<any | null>(null);
  const [selected, setSelected] = useState(0);
  const [msg, setMsg] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isVoting, setIsVoting] = useState(false);
  const [fhe, setFhe] = useState<any | null>(null);
  const [hasVoted, setHasVoted] = useState(false);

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
      try { setSigner(await bp.getSigner()); } catch {}
    })();
  }, []);

  const loadInfo = useCallback(async () => {
    if (!contract || !id) return;
    setIsLoading(true);
    try {
      const tuple = await (contract as any).getProposalInfo(id);
      const status = await (contract as any).getProposalStatus?.(id) ?? 0;
      setInfo({
        id,
        proposalTitle: tuple[0],
        proposalDesc: tuple[1],
        choices: tuple[2],
        launchTime: Number(tuple[3]),
        closeTime: Number(tuple[4]),
        resultsRevealed: tuple[5],
        creator: tuple[6],
        status: Number(status),
      });
      if (signer) {
        const withSigner = (new ethers.Contract((VoteChainAddresses as any)[String(chainId)]?.address, VoteChainABI.abi, provider!));
        const user = await signer.getAddress();
        const used: bigint = await (withSigner as any).getSubmissionCountByAddress(id, user);
        const max: bigint = await (withSigner as any).getMaxSubmissionsPerAddress(id);
        setHasVoted(Number(used) >= Number(max));
      } else {
        setHasVoted(false);
      }
    } catch (e) {
      setMsg("加载失败");
    } finally {
      setIsLoading(false);
    }
  }, [contract, id, provider, chainId, signer]);

  useEffect(() => { loadInfo(); }, [loadInfo]);

  const ensureFhe = useCallback(async () => {
    if (!chainId) return null;
    const rpcs: Record<number, string> = { 31337: "http://localhost:8545" };
    const rpcUrl = rpcs[chainId] ?? "http://localhost:8545";
    const meta = await import("@/fhevm/internal/PublicKeyStorage");
    const rel = await meta.PublicKeyStorage.get();
    const mod = await loadMock();
    const inst = await (mod as any).fhevmMockCreateInstance({ rpcUrl, chainId, metadata: rel });
    setFhe(inst);
    return inst;
  }, [chainId]);

  const voteIndex = useCallback(async () => {
    if (!contract || !signer || chainId===undefined || !info || hasVoted) return;
    setIsVoting(true);
    setMsg("正在提交投票...");
    try {
      const instance = fhe || (await ensureFhe());
      if (!instance) return;
      const input = instance.createEncryptedInput((contract as any).target, (signer as any).address);
      input.add32(selected);
      const enc = await input.encrypt();
      const withSigner = contract.connect(signer);
      const tx = await (withSigner as any).submitVote(id, enc.handles[0], enc.inputProof);
      const r = await tx.wait();
      setMsg(`投票成功！tx: ${r?.hash}`);
      setHasVoted(true);
    } catch (e: any) {
      setMsg(`投票失败: ${e?.message || '未知错误'}`);
    } finally {
      setIsVoting(false);
    }
  }, [contract, signer, chainId, info, fhe, ensureFhe, selected, id, hasVoted]);

  const voteOneHot = useCallback(async () => {
    if (!contract || !signer || chainId===undefined || !info || hasVoted) return;
    setIsVoting(true);
    setMsg("正在提交聚合同态投票...");
    try {
      const instance = fhe || (await ensureFhe());
      if (!instance) return;
      const input = instance.createEncryptedInput((contract as any).target, (signer as any).address);
      const onehot = new Array(info.choices.length).fill(0).map((_, i) => (i===selected?1:0));
      for (const v of onehot) input.add32(v);
      const enc = await input.encrypt();
      const withSigner = contract.connect(signer);
      const tx = await (withSigner as any).submitVoteOneHot?.(id, enc.handles, enc.inputProof);
      const r = await tx.wait();
      setMsg(`同态投票成功！tx: ${r?.hash}`);
      setHasVoted(true);
    } catch (e: any) {
      setMsg(`投票失败: ${e?.message || '未知错误'}`);
    } finally {
      setIsVoting(false);
    }
  }, [contract, signer, chainId, info, fhe, ensureFhe, selected, id, hasVoted]);

  const fmt = (t: number) => new Date(t*1000).toLocaleString('en-US');
  const canVote = info && info.status===1 && !isVoting && !hasVoted;

  if (isLoading) return <div className="flex items-center justify-center py-16"><div className="text-gray-600">Loading...</div></div>;
  if (!info) return <div className="surface p-10 text-center">Proposal not found</div>;

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div className="surface p-6">
        <div className="flex items-center gap-3 mb-2">
          <h1 className="text-2xl font-bold text-brand-700">{info.proposalTitle}</h1>
          <span className="badge">{info.status===1? 'Active' : info.status===0? 'Not started' : info.status>=2? 'Ended' : '—'}</span>
          <Link href={`/analytics?proposalId=${id}`} className="btn-outline ml-auto">Analytics</Link>
        </div>
        {info.proposalDesc && <p className="text-gray-600 mb-4">{info.proposalDesc}</p>}
        <div className="flex flex-wrap gap-4 text-sm text-gray-500">
          <span>开始于 {fmt(info.launchTime)}</span>
          <span>结束于 {fmt(info.closeTime)}</span>
          <span className="font-mono">创建者 {info.creator.slice(0,6)}...{info.creator.slice(-4)}</span>
        </div>
      </div>

      {hasVoted && (
        <div className="surface p-4 text-center text-brand-700">You have already voted. One vote per address.</div>
      )}

      {canVote && (
        <div className="surface p-6">
          <h2 className="text-lg font-semibold text-gray-800 mb-4">Choose your vote</h2>
          <div className="space-y-3 mb-6">
            {info.choices.map((c: string, i: number) => (
              <label key={i} className={`block p-4 rounded-xl border-2 cursor-pointer transition-all duration-300 ${selected===i? 'border-brand-500 bg-brand-50 shadow-neon-sm' : 'border-gray-200 hover:border-brand-300 hover:bg-brand-50/50'}`}>
                <div className="flex items-center gap-3">
                  <input type="radio" checked={selected===i} onChange={()=>setSelected(i)} className="w-5 h-5 text-brand-600" />
                  <div className={`${selected===i? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-600'} w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium`}>{String.fromCharCode(65+i)}</div>
                  <span className="font-medium text-gray-800">{c}</span>
                </div>
              </label>
            ))}
          </div>
          <div className="flex gap-3">
            <button onClick={voteIndex} disabled={isVoting} className="btn-primary flex-1">Vote (index)</button>
            <button onClick={voteOneHot} disabled={isVoting} className="btn-outline flex-1">Vote (one‑hot)</button>
          </div>
        </div>
      )}

      {msg && <div className="surface p-4 text-center text-sm text-gray-700">{msg}</div>}
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center py-16"><div className="text-gray-600">Loading...</div></div>}>
      <Content />
    </Suspense>
  );
}


