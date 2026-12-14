import { Tokenizer } from '@huggingface/tokenizers';
import * as ort from 'onnxruntime-web/wasm';

export type NeuralFiles = { network: Uint8Array; tokenizer: Uint8Array; config: Uint8Array; wasm: Uint8Array };
export type Passage = { text: string; tokens: number; logit: number };
export type NeuralResult = { margin: number; passages: Passage[] };

// One section per request. Each token is counted once. Preserve complete
// sentences where possible and split long runs instead of truncating them.
export async function createNeural(files: NeuralFiles, positiveIndex = 1) {
  const decode = (b: Uint8Array) => JSON.parse(new TextDecoder().decode(b));
  const tokenizer = new Tokenizer(decode(files.tokenizer), decode(files.config));
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmBinary = files.wasm;
  const session = await ort.InferenceSession.create(files.network, { executionProviders: ['wasm'] });
  const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });
  const limit = 254;
  function windows(raw: string) {
    const text = raw.normalize('NFKC').replace(/https?:\/\/\S+|\$[^$\n]+\$|\[[\d\s,–-]+\]/gu,' ')
      .replace(/\s+/g, ' ').trim();
    const chunks: number[][] = [];
    let current: number[] = [];
    let count = 0;
    const flush = () => {
      if (current.length) chunks.push(current);
      current = [];
      count = 0;
    };
    for (const {segment} of segmenter.segment(text)) {
      const ids = tokenizer.encode((current.length ? ' ' : '') + segment.trim(), {add_special_tokens:false}).ids;
      if (current.length && current.length + ids.length > limit) flush();
      for (let i=0;i<ids.length;i+=limit) {
        current.push(...ids.slice(i,i+limit));
        if (++count === 3 || current.length >= limit) flush();
      }
    }
    flush();
    // A tiny remainder alone carries little context.
    const last = chunks.at(-1);
    const prior = chunks.at(-2);
    if (last && prior && last.length < 22 && prior.length + last.length <= limit) {
      prior.push(...last);
      chunks.pop();
    }
    return chunks;
  }

  async function analyze(text: string, progress?: (done:number,total:number)=>void): Promise<NeuralResult> {
    const chunks = windows(text);
    if (!chunks.length) throw Error('The neural model found no readable text.');
    const passages: Passage[] = [];
    let sum = 0, weight = 0;
    for (const ids of chunks) {
      const seq = [0,...ids,2];
      const dims = [1,seq.length];
      const input = new ort.Tensor('int64', BigInt64Array.from(seq, BigInt), dims);
      const mask = new ort.Tensor('int64', new BigInt64Array(seq.length).fill(1n), dims);
      const outputs = await session.run({input_ids:input,attention_mask:mask});
      const logits = outputs.logits.data;
      const delta = Number(logits[positiveIndex]) - Number(logits[1-positiveIndex]);
      input.dispose(); mask.dispose();
      for (const out of Object.values(outputs)) out.dispose();
      if (!Number.isFinite(delta)) throw Error('The neural classifier returned an invalid score.');
      const logit = Math.max(-8,Math.min(8,delta));
      sum += logit * ids.length;
      weight += ids.length;
      passages.push({text:tokenizer.decode(ids).trim(), tokens:ids.length, logit});
      progress?.(passages.length, chunks.length);
    }
    return { margin:sum/weight, passages };
  }
  return {analyze, release:()=>session.release()};
}
