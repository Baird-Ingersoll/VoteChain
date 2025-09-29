"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ethers } from "ethers";
import { VoteChainABI } from "@/abi/VoteChainABI";
import { VoteChainAddresses } from "@/abi/VoteChainAddresses";

export default function CreatePage() {
  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null);
  const [signer, setSigner] = useState<ethers.JsonRpcSigner | null>(null);
  const [chainId, setChainId] = useState<number | undefined>();
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [choices, setChoices] = useState<string[]>(["Option A", "Option B"]);
  const [start, setStart] = useState<number | null>(null);
  const [end, setEnd] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);
  const [msg, setMsg] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    (async () => {
      if (!window?.ethereum) return;
      const bp = new ethers.BrowserProvider(window.ethereum);
      setProvider(bp);
      const net = await bp.getNetwork();
      setChainId(Number(net.chainId));
      try { setSigner(await bp.getSigner()); } catch {}
      const now = Math.floor(Date.now() / 1000);
      setStart(now + 60);
      setEnd(now + 3600);
      setMounted(true);
    })();
  }, []);

  const contract = useMemo(() => {
    if (!provider || !chainId || !signer) return null;
    const addr = (VoteChainAddresses as any)[String(chainId)]?.address;
    if (!addr) return null;
    return new ethers.Contract(addr, VoteChainABI.abi, signer);
  }, [provider, chainId, signer]);

  const addChoice = () => setChoices([...choices, `Option ${String.fromCharCode(65 + choices.length)}`]);
  const removeChoice = (i: number) => choices.length > 2 && setChoices(choices.filter((_, idx) => idx !== i));
  const updateChoice = (i: number, v: string) => setChoices(choices.map((c, idx) => (idx === i ? v : c)));

  const tsToLocal = (t: number | null) => {
    if (!t) return "";
    const d = new Date(t * 1000);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${y}-${m}-${day}T${hh}:${mm}`;
  };
  const localToTs = (s: string) => Math.floor(new Date(s).getTime() / 1000);
  const fmt = (t: number | null) => (!t ? "" : new Date(t * 1000).toLocaleString('en-US'));

  const launch = useCallback(async () => {
    if (!contract || !title.trim() || choices.some(c => !c.trim()) || start === null || end === null) {
      setMsg("Please fill in all required fields");
      return;
    }
    setIsLoading(true);
    setMsg("Creating proposal...");
    try {
      const tx = await (contract as any).launchProposal(
        title.trim(),
        desc.trim(),
        choices.map(c => c.trim()),
        BigInt(start),
        BigInt(end),
        1
      );
      setMsg("Transaction submitted, awaiting confirmation...");
      const r = await tx.wait();
      setMsg(`Created successfully! Tx: ${r?.hash}`);
      setTitle(""); setDesc(""); setChoices(["Option A","Option B"]);
      const now = Math.floor(Date.now() / 1000); setStart(now+60); setEnd(now+3600);
    } catch (e: any) {
      setMsg(`Creation failed: ${e?.message || 'Unknown error'}`);
    } finally {
      setIsLoading(false);
    }
  }, [contract, title, desc, choices, start, end]);

  return (
    <div className="max-w-3xl mx-auto space-y-8">
      <div className="text-center">
        <h1 className="heading mb-2">Create Proposal</h1>
        <p className="text-gray-600">Set title, description, options and time window</p>
      </div>

      <div className="surface p-6 space-y-6">
        <div>
          <label className="block text-sm text-gray-600 mb-2">Title *</label>
          <input className="input" value={title} onChange={e=>setTitle(e.target.value)} placeholder="Enter a title" />
        </div>
        <div>
          <label className="block text-sm text-gray-600 mb-2">Description</label>
          <textarea className="input resize-none" rows={3} value={desc} onChange={e=>setDesc(e.target.value)} placeholder="Optional" />
        </div>
        <div>
          <label className="block text-sm text-gray-600 mb-2">Options *</label>
          <div className="space-y-3">
            {choices.map((c, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center font-medium">{String.fromCharCode(65+i)}</div>
                <input className="input flex-1" value={c} onChange={e=>updateChoice(i, e.target.value)} placeholder={`Option ${String.fromCharCode(65+i)}`} />
                {choices.length>2 && (
                  <button onClick={()=>removeChoice(i)} className="btn-outline px-3 py-2">Remove</button>
                )}
              </div>
            ))}
          </div>
          {choices.length<10 && (
            <button onClick={addChoice} className="mt-3 btn-outline">Add Option</button>
          )}
        </div>
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm text-gray-600 mb-2">Start Time</label>
            <input type="datetime-local" className="input" value={tsToLocal(start)} onChange={e=>setStart(localToTs(e.target.value))} />
            {mounted && <div className="text-xs text-gray-500 mt-1">{fmt(start)}</div>}
          </div>
          <div>
            <label className="block text-sm text-gray-600 mb-2">End Time</label>
            <input type="datetime-local" className="input" value={tsToLocal(end)} onChange={e=>setEnd(localToTs(e.target.value))} />
            {mounted && <div className="text-xs text-gray-500 mt-1">{fmt(end)}</div>}
          </div>
        </div>
        <div>
          <button onClick={launch} disabled={isLoading || !title.trim() || choices.some(c=>!c.trim()) || start===null || end===null || (start!==null && end!==null && start>=end)} className="btn-primary w-full">
            {isLoading ? "Creating..." : "Create Proposal"}
          </button>
        </div>
      </div>

      {msg && (
        <div className="surface p-4 text-center">
          <p className="text-sm text-gray-700">{msg}</p>
        </div>
      )}
    </div>
  );
}
