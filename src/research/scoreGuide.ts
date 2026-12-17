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
export const signalNote='The score measures writing patterns on a 0-100 scale. It cannot tell who wrote the text or how much AI was used.';
