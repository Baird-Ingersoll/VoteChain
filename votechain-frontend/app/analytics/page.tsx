"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ethers } from "ethers";
import dynamic from "next/dynamic";
const loadMock = () => import("@/fhevm/internal/mock/fhevmMock");

import { VoteChainABI } from "@/abi/VoteChainABI";
import { VoteChainAddresses } from "@/abi/VoteChainAddresses";
import { GenericStringInMemoryStorage } from "@/fhevm/GenericStringStorage";
import { FhevmDecryptionSignature } from "@/fhevm/FhevmDecryptionSignature";

// 注册并按需动态引入图表组件，避免 undefined 组件错误
import {
  Chart as ChartJS,
  ArcElement,
  Tooltip,
  Legend,
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
} from "chart.js";
ChartJS.register(ArcElement, Tooltip, Legend, CategoryScale, LinearScale, BarElement, PointElement, LineElement);
const Bar = dynamic(() => import("react-chartjs-2").then(m => m.Bar), { ssr: false });
const Line = dynamic(() => import("react-chartjs-2").then(m => m.Line), { ssr: false });
const Pie = dynamic(() => import("react-chartjs-2").then(m => m.Pie), { ssr: false });

function AnalyticsContent() {
  const params = useSearchParams();
  const initId = params?.get("proposalId");

  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null);
  const [signer, setSigner] = useState<ethers.JsonRpcSigner | null>(null);
  const [chainId, setChainId] = useState<number | undefined>();
  const [count, setCount] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(initId ? Number(initId) : null);
  const [proposal, setProposal] = useState<any | null>(null);
  const [encAgg, setEncAgg] = useState<string[] | null>(null);
  const [clear, setClear] = useState<Record<string, bigint> | null>(null);
  const [msg, setMsg] = useState("");
  const [fhe, setFhe] = useState<any | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);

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

  useEffect(() => {
    (async () => {
      if (!contract) return;
      const c = Number(await (contract as any).getTotalProposals());
      setCount(c);
      if (selectedId) {
        // 自动加载预选ID
        loadProposal(selectedId);
      }
    })();
  }, [contract]);

  const loadProposal = useCallback(async (id: number) => {
    if (!contract || !id) return;
    try {
      const tuple = await (contract as any).getProposalInfo(id);
      setProposal({
        id,
        title: tuple[0],
        desc: tuple[1],
        choices: tuple[2],
        closeTime: Number(tuple[4])
      });
      try {
        const enc = await (contract as any).getEncryptedAggregate?.(id);
        setEncAgg(enc);
      } catch {
        setEncAgg(null);
      }
      setClear(null);
      setMsg("");
    } catch (e: any) {
      setMsg(`Failed to load proposal: ${e?.message || 'Unknown error'}`);
    }
  }, [contract]);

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

  const decrypt = useCallback(async () => {
    if (!contract || !encAgg || !signer) return;
    setIsDecrypting(true);
    setMsg("Decrypting...");
    try {
      const instance = fhe || (await ensureFhe());
      if (!instance) return;
      const sig = await FhevmDecryptionSignature.loadOrSign(
        instance,
        [(contract as any).target],
        signer,
        new GenericStringInMemoryStorage()
      );
      if (!sig) { setMsg("Failed to generate decryption signature"); return; }
      const items = encAgg.map(h => ({ handle: h, contractAddress: (contract as any).target }));
      const res = await instance.userDecrypt(
        items,
        sig.privateKey,
        sig.publicKey,
        sig.signature,
        sig.contractAddresses,
        sig.userAddress,
        sig.startTimestamp,
        sig.durationDays
      );
      setClear(res as unknown as Record<string, bigint>);
      setMsg("Decrypted successfully!");
    } catch (e: any) {
      setMsg(`Decrypt failed: ${e?.message || 'Unknown error'}`);
    } finally {
      setIsDecrypting(false);
    }
  }, [contract, encAgg, signer, fhe, ensureFhe]);

  const results = useMemo(() => {
    if (!proposal || !encAgg || !clear) return [] as { option: string; votes: number }[];
    return proposal.choices.map((opt: string, i: number) => {
      const handle = encAgg[i];
      const votes = handle ? Number((clear as any)[handle] || 0) : 0;
      return { option: opt, votes };
    });
  }, [proposal, encAgg, clear]);

  const chartData = useMemo(() => {
    const labels = results.map(r => r.option);
    const data = results.map(r => r.votes);
    return {
      labels,
      datasets: [
        { label: "票数", data, backgroundColor: "rgba(139,92,246,0.6)", borderColor: "#8b5cf6" },
      ]
    };
  }, [results]);

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <div className="surface p-6">
        <h1 className="text-2xl font-bold text-brand-700 mb-4">Analytics</h1>
        <div className="grid md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label className="block text-sm text-gray-600 mb-2">Select proposal</label>
            <div className="flex gap-2">
              <select className="input" value={selectedId ?? ''} onChange={e => setSelectedId(Number(e.target.value))}>
                <option value="" disabled>Select proposal ID</option>
                {Array.from({ length: count }, (_, i) => i + 1).map(id => (
                  <option key={id} value={id}>{id}</option>
                ))}
              </select>
              <button className="btn-outline" onClick={() => selectedId && loadProposal(selectedId)}>Load</button>
            </div>
            {proposal && (
              <div className="mt-4 text-sm text-gray-600">
                <div className="font-medium text-gray-800">{proposal.title}</div>
                <div className="">Options: {proposal.choices.length}, ends at {new Date(proposal.closeTime*1000).toLocaleString('en-US')}</div>
              </div>
            )}
          </div>
          <div className="flex items-end">
            <button className="btn-primary w-full" onClick={decrypt} disabled={!encAgg || isDecrypting}>{isDecrypting? 'Decrypting...' : 'Decrypt aggregate'}</button>
          </div>
        </div>
      </div>

      {proposal && results.length > 0 && (
        <div className="grid md:grid-cols-2 gap-6">
          <div className="surface p-4">
            <div className="font-semibold mb-2">Bar</div>
            {/* @ts-ignore */}
            <Bar data={chartData} />
          </div>
          <div className="surface p-4">
            <div className="font-semibold mb-2">Line</div>
            {/* @ts-ignore */}
            <Line data={chartData} />
          </div>
          <div className="surface p-4 md:col-span-2">
            <div className="font-semibold mb-2">Pie</div>
            {/* @ts-ignore */}
            <Pie data={{
              labels: results.map(r => r.option),
              datasets: [{ data: results.map(r => r.votes), backgroundColor: ["#8b5cf6", "#06b6d4", "#f59e0b", "#10b981", "#ef4444", "#3b82f6"] }]
            }} />
          </div>
        </div>
      )}

      {msg && <div className="surface p-4 text-center text-sm text-gray-700">{msg}</div>}
    </div>
  );
}

export default function AnalyticsPage() {
  return (
    <Suspense fallback={<div className="max-w-5xl mx-auto p-6">Loading analytics...</div>}>
      <AnalyticsContent />
    </Suspense>
  );
}
