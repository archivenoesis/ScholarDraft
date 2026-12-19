import { unzipSync } from 'fflate';
import { createNeural } from './neural';
import {deepStore,verifyDeep} from './deepStore';

let engine: Awaited<ReturnType<typeof createNeural>> | undefined;
const send=(data:unknown)=>self.postMessage(data);
self.onmessage=async ({data})=>{
  try {
    if(data.bytes||data.loadStored) {
      // Transferred packages are checked by the caller. Verify locally
      // retrieved bytes here before opening any entry from the archive.
      const bytes=data.loadStored?await deepStore('read'):data.bytes;
      if(!(bytes instanceof ArrayBuffer))throw Error('Reinstall the Deep package to continue.');
      if(data.loadStored)await verifyDeep(bytes);
      const files=unzipSync(new Uint8Array(bytes));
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
