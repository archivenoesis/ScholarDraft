import React from 'react';
import {algorithmLines, type AlgorithmData} from '../extensions/Algorithm';

export function AlgorithmPreview({data,number,rows=algorithmLines(data.steps)}:{
  data:AlgorithmData; number?:number; rows?:ReturnType<typeof algorithmLines>;
}){
  return <div className="sd-algorithm">
    {number!=null&&<div className="sd-caption"><strong>Algorithm {number} </strong>{data.caption}</div>}
    {data.input&&<div><strong>Input: </strong>{data.input}</div>}
    {data.output&&<div><strong>Output: </strong>{data.output}</div>}
    {rows.map(({keyword,text,indent},i)=><div className="sd-step" key={i}><span>{i+1}</span>
      <div style={{paddingLeft:Math.min(indent,24)+'ch'}}><strong>{keyword}</strong>{text.slice(keyword.length)}</div></div>)}
  </div>;
}
