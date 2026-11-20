import { ConfigService } from '@nestjs/config';
import { alignParagraphs, paragraphs, RevisionAnalysisProvider } from './revision-analysis.provider';
describe('revision analysis evidence',()=>{
  afterEach(()=>jest.restoreAllMocks());
  it('pairs reordered paragraphs and retains unmatched additions without a quality threshold',()=>{
    expect(paragraphs('First.\n\nSecond.')).toEqual(['First.','Second.']);
    const rows=alignParagraphs(['A','B'],['B','A','C'],[[1,0],[0,1],[0,1],[1,0],[0.7,0.7]]);
    expect(rows).toEqual([{id:0,beforeIndex:1,afterIndex:0,similarity:1},{id:1,beforeIndex:0,afterIndex:1,similarity:1},{id:2,beforeIndex:null,afterIndex:2,similarity:null}]);
  });
  it('rejects invented evidence even when the model supplies high confidence',async()=>{
    const provider=new RevisionAnalysisProvider(new ConfigService({OPENAI_API_KEY:'fixture-key'}));
    jest.spyOn(globalThis,'fetch').mockResolvedValue({ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({changes:[{id:0,category:'deep',confidence:0.99,evidenceBefore:'Invented student quote',evidenceAfter:'I love libraries.',explanation:'More detail.'}]})}}]})} as any);
    await expect(provider.classify(['I like libraries.'],['I love libraries.'],[{id:0,beforeIndex:0,afterIndex:0,similarity:0.9}],'en')).rejects.toThrow();
  });
  it('accepts grounded excerpts and keeps uncalibrated model confidence separate from cosine similarity',async()=>{
    const provider=new RevisionAnalysisProvider(new ConfigService({OPENAI_API_KEY:'fixture-key'}));
    jest.spyOn(globalThis,'fetch').mockResolvedValue({ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({changes:[{id:0,category:'surface',confidence:0.6,evidenceBefore:'like',evidenceAfter:'love',explanation:'A word choice change.'}]})}}]})} as any);
    const result=await provider.classify(['I like libraries.'],['I love libraries.'],[{id:0,beforeIndex:0,afterIndex:0,similarity:0.9}],'en');
    expect(result.changes[0]).toEqual(expect.objectContaining({confidence:0.6,similarity:0.9,evidenceBefore:'like',evidenceAfter:'love'}));
  });
  it('rejects malformed embedding arrays',async()=>{
    const provider=new RevisionAnalysisProvider(new ConfigService({OPENAI_API_KEY:'fixture-key'}));
    jest.spyOn(globalThis,'fetch').mockResolvedValue({ok:true,json:async()=>({data:[{index:0,embedding:[0,0]}]})} as any);
    await expect(provider.embeddings(['Student text'])).rejects.toThrow();
  });
});
