import { unzipSync } from 'fflate';
import { createNeural } from './neural';

let engine: Awaited<ReturnType<typeof createNeural>> | undefined;
const send=(data:unknown)=>self.postMessage(data);
self.onmessage=async ({data})=>{
  try {
    if(data.bytes) {
      // The caller checks the complete archive hash before transferring it.
      const files=unzipSync(new Uint8Array(data.bytes));
      engine=await createNeural({
        network:files['model_quantized.onnx'], tokenizer:files['tokenizer.json'],
        config:files['tokenizer_config.json'], wasm:files['ort-wasm-simd-threaded.wasm']
      });
      send({ready:true});
    } else {
      if(!engine)throw Error('Deep model is unavailable.');
      const result=await engine.analyze(data.text,(done,total)=>send({progress:[done,total]}));
      send({result});
    }
  }catch(e){send({error:e instanceof Error?e.message:'Deep Check failed.'});}
};
