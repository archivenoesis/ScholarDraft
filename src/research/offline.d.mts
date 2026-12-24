// Public interface of the separately installed, hash-pinned offline module.
import type {NeuralResult} from './neural';
export type Kind='abstract'|'introduction'|'body'|'conclusion';
export type Signal='higher'|'uncertain'|'lower';
export type Mode='standard'|'deep'|'hybrid';
export interface Model {readonly format:'scholardraft-ensemble-v1'|'scholardraft-ensemble-v2'}
export type PaperContext={withoutSection?:number;spanMatch?:boolean};
export type RewritePattern={
  openings?:number;phrases?:number;linked:number;
  sentences?:number;paragraphs?:number;average?:number;variation?:number;
  examples:{unit:number;paragraph:number;start:number;end:number}[];
};
type Anchor={unit:number;position:number;start:number;end:number};
/** Additional review observations. These never change model scores or flags. */
export function rewritePattern(texts:string[]):RewritePattern|undefined;
export function singleBodyStructure(text:string):{regions:3;words:number}|undefined;
export function draftOverlap(before:string[],after:string[]):{
  ordered:number;shared:number;aligned?:number;examples:{left:Anchor;right:Anchor}[];
}|undefined;
export function draftPassages(before:string[],after:string[]):{left:Anchor;right:Anchor}[][]|undefined;
export function draftDetails(before:string[],after:string[]):{
  supported:number;examples:{left:Anchor[];right:Anchor[]}[];
}|undefined;
export function draftTerms(before:string[],after:string[]):ReturnType<typeof draftDetails>;
export type PaperExample={index:number;third:number;without:number;reason:'wording'|'order'|'transition'|'combined'};
export function tracePaperMatch(text:string,points:number,spans:{start:number;end:number}[],signal:AbortSignal):Promise<{tested:number;examples:PaperExample[]}|undefined>;
type Part={kind:Kind;text:string;blocks?:boolean[]};
type Match='direct'|'edited'|'rewritten'|'ambiguous';
type Comparison={match:Match|null;support:boolean;family?:string};
type Effect={phrase:string;delta:number};
type Extra={name:string;points:number;prior:number;conflict?:boolean;priorConflict?:boolean;span?:{start:number;end:number}};
export interface Measurement {
  words:number;value:number;signal:Signal;parts:number;comparison:Comparison;
  enhanced:boolean;standard?:number;deep?:number;extra?:Extra;
  pattern?:number;supplemental?:boolean;agreement?:number;beforeAgreement?:number;
  baseStandard?:number;baseDeep?:number;neuralMargin?:number;neuralWeight?:number;
  influences:Effect[];deepInfluences:Effect[];windows:number;
  support?:{kind:Kind;share:number;joint:number;wording:number};
  evidence:{text:string;points:number;delta:number|null}[];
  style:{sentences:number;metrics:[string,number|null,string][];phrases:[string,number][]};
}
export interface DocumentScore {
  score:number;standard?:number;deep?:number;whole:number;recurring?:number;
  enhancedPaper?:Extra;sections:number;matches:number;regions?:3;
}
export const MIN_WORDS:number,paperShare:number,deepVersion:string,comparisonVersion:string;
export const patterns:Record<Match|'combined',string>;
export function decodeStandard(bytes:Uint8Array):Model;
export function tokenCount(text:string):number;
export function skippedReason(text:string):string;
export function eligibleProse(text:string):{tokens:string[]}|null;
/** Isolated technical comparison for an eligible body passage. */
export function technicalPassage(text:string):number|undefined;
/** Secondary technical comparison. Offsets refer to the supplied text. */
export function technicalContext(text:string,signal:AbortSignal):Promise<{
  start:number;end:number;words:number;points:number;
}|undefined>;
export function groupableWords(text:string):number;
export function displayScore(value:number):string;
export function signalFor(value:number):Signal;
export function patternOf(row:Measurement):Match|'combined'|null;
export function reviewBand(raw:Signal,comparison:Comparison,strict:boolean,before?:number,enhanced?:number):Signal;
export function reviewInContext(row:PaperContext,paper?:DocumentScore):boolean;
export function measure(text:string,kind:Kind,model?:Model,neural?:NeuralResult,enhanced?:boolean):Measurement|null;
/** Allow a comparison within one complete body only on a full scan in Sections mode. */
export function scoreDocument(parts:Part[],rows:Measurement[],options?:{fullPaper:boolean}):DocumentScore|undefined;
export function explainPaper(paper:DocumentScore,units:Part[],findings:(PaperContext & {result:Measurement|null})[],paragraphs:boolean,signal:AbortSignal):Promise<void>;
export function summarize(rows:Measurement[],words:number,paper?:DocumentScore):{
  score:number;passageMean:number;standard:number;deep:number;words:number;flagged:number;
  uncertain:number;directShare:number;rewrittenShare:number;combinedShare:number;
  coverage:number;flaggedShare:number;agreement:number;
};

export function passageDecision(kind:Kind,row:Measurement,strict?:boolean):Measurement;
