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

function Content() {
  const params = useSearchParams();
  const idParam = params?.get("id");
  const id = idParam ? Number(idParam) : 0;

  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null);
  const [signer, setSigner] = useState<ethers.JsonRpcSigner | null>(null);
  const [chainId, setChainId] = useState<number | undefined>();
  const [info, setInfo] = useState<any | null>(null);
  const [encAgg, setEncAgg] = useState<string[] | null>(null);
  const [clear, setClear] = useState<Record<string, bigint> | null>(null);
  const [msg, setMsg] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [fhe, setFhe] = useState<any | null>(null);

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
      if (!contract || !id) return;
      setIsLoading(true);
      try {
        const tuple = await (contract as any).getProposalInfo(id);
        setInfo({
          id,
          title: tuple[0],
          desc: tuple[1],
          choices: tuple[2],
          closeTime: Number(tuple[4])
        });
        try {
          const enc = await (contract as any).getEncryptedAggregate?.(id);
          setEncAgg(enc);
        } catch {}
      } finally {
        setIsLoading(false);
      }
    })();
  }, [contract, id]);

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
    if (!contract || !signer || !encAgg || !info) return;
    setIsDecrypting(true);
    setMsg("正在解密...");
    try {
      const instance = fhe || (await ensureFhe());
      if (!instance) return;
      const sig = await FhevmDecryptionSignature.loadOrSign(
        instance,
        [(contract as any).target],
        signer,
        new GenericStringInMemoryStorage()
      );
      if (!sig) { setMsg("生成解密签名失败"); return; }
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
      setMsg("解密成功！");
    } catch (e: any) {
      setMsg(`解密失败: ${e?.message || '未知错误'}`);
    } finally {
      setIsDecrypting(false);
    }
  }, [contract, signer, encAgg, info, fhe, ensureFhe]);

  const results = () => {
    if (!info || !encAgg || !clear) return [] as { option: string; votes: number; index: number }[];
    return info.choices.map((option: string, index: number) => {
      const handle = encAgg[index];
      const votes = handle ? Number((clear as any)[handle] || 0) : 0;
      return { option, votes, index };
    });
  };

  const data = results();
  const total = data.reduce((s, r) => s + r.votes, 0);
  const max = Math.max(...data.map(r => r.votes), 1);

  if (isLoading) return <div className="flex items-center justify-center py-16"><div className="text-gray-600">Loading...</div></div>;
  if (!info) return <div className="surface p-10 text-center">Proposal not found</div>;

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div className="surface p-6">
        <h1 className="text-2xl font-bold text-brand-700">{info.title}</h1>
        <p className="text-gray-600 mt-2">{info.desc}</p>
      </div>

      {encAgg && !clear && (
        <div className="surface p-6 text-center">
          <p className="text-gray-700 mb-4">Encrypted aggregate detected. Click to decrypt.</p>
          <button onClick={decrypt} disabled={isDecrypting} className="btn-primary">
            {isDecrypting ? "Decrypting..." : "Decrypt aggregate"}
          </button>
        </div>
      )}

      {clear && data.length>0 && (
        <div className="surface p-6">
          <div className="space-y-4">
            {data.map((r, i) => {
              const pct = total>0 ? r.votes/total*100 : 0;
              const w = total>0 ? r.votes/max*100 : 0;
              const win = r.votes===max && r.votes>0;
              return (
                <div key={i} className={`p-4 rounded-xl border-2 ${win? 'border-green-300 bg-green-50' : 'border-gray-200 bg-gray-50'}`}>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div className={`${win? 'bg-green-500 text-white' : 'bg-gray-200 text-gray-700'} w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium`}>{String.fromCharCode(65+i)}</div>
                      <span className="font-medium text-gray-800">{r.option}</span>
                    </div>
                    <div className="text-right">
                      <div className="text-lg font-bold text-gray-800">{r.votes}</div>
                      <div className="text-sm text-gray-500">{pct.toFixed(1)}%</div>
                    </div>
                  </div>
                  <div className="w-full h-3 rounded-full bg-gray-200 overflow-hidden">
                    <div className={`${win? 'bg-green-500' : 'bg-gray-400'} h-full rounded-full`} style={{ width: `${w}%` }} />
                  </div>
                </div>
              );
            })}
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


