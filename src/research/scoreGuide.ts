export const scoreBands = [
  {min:0, range:'Below 20', label:'Very low signal - Consistent with human writing'},
  {min:20, range:'20 to <40', label:'Weak signal - AI assistance unclear'},
  {min:40, range:'40 to <75', label:'Mixed signal - Possible AI assistance'},
  {min:75, range:'75 to 100', label:'High AI signal'},
] as const;

export function scoreBand(score:number){
  return scoreBands[score>=75?3:score>=40?2:score>=20?1:0];
}

export const scoreGuide=scoreBands.map(b=>b.range+' - '+b.label).join('. ')+'.';
export const signalNote='The score measures writing patterns on a 0-100 scale. A passage marked uncertain stays unflagged even at 75 or above. The score cannot tell who wrote the text or how much AI was used.';

export function paperMatchSummary(paper:{sections:number;matches:number;regions?:3}){
  if(paper.regions)return 'The checker divided one body of text into three parts at sentence boundaries. The base comparison found draft matches in '+paper.matches+' of the three parts.';
  return 'The base comparison found draft matches in '+paper.matches+' of '+paper.sections+' sections.';
}

export function paperMatchNote(paper?:{score:number;enhancedPaper?:{name:string;prior:number}}){
  const match=paper?.enhancedPaper;
  if(paper && match?.name==='Wording and sentence structure across thirds' && paper.score>match.prior)
    return 'The checker compared wording and sentence patterns across three parts of the paper. These patterns can survive rewriting, but they cannot show who wrote the first draft.';
}
