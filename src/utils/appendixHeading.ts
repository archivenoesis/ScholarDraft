// A prose reference such as "Appendix A shows the data" must not
// open a section or restart extraction inside a bibliography.
export function appendixHeading(text:string){
  if(text.length>180)return;
  const match=/^(?:(?:[ivxlcdm]+[.)]?|\d+(?:\.\d+)*[.)]?|[a-z][.)])\s+)?(appendix|appendices)\b(?:\s+([a-z]|\d+|[ivxlcdm]+)\b)?(.*)$/i.exec(text);
  if(!match)return;
  const [,word,id,tail]=match;
  const suffix=tail.trim();
  if(suffix&&!/^[.:—–-]/.test(suffix)&&!(id&&/^[A-Z]/.test(suffix)&&!/[.!?]$/.test(suffix)))return;
  return (word.toLowerCase()==='appendix'?'Appendix':'Appendices')+(id?' '+id.toUpperCase():'')+
    (suffix&&!/^[.:]$/.test(suffix)?tail:'');
}
