export type SeasonalEvent = { id: string; name: string; theme: string; start: string; end: string; region?: string[]; icon: string };
export type SeasonalPrefs = { enabled: boolean; regionMode: 'regional' | 'international' | 'manual'; country: string; region: string; immersive: boolean; logo: boolean; animations: boolean; religious: boolean; selected: string[] };
export const SEASONAL_PREFS_KEY = 'sf_seasonal_prefs_v1';
export const DEFAULT_SEASONAL_PREFS: SeasonalPrefs = { enabled: true, regionMode: 'regional', country: '', region: '', immersive: true, logo: true, animations: true, religious: true, selected: [] };
export function loadSeasonalPrefs(): SeasonalPrefs {
  try { return { ...DEFAULT_SEASONAL_PREFS, ...JSON.parse(localStorage.getItem(SEASONAL_PREFS_KEY) || '{}') }; } catch { return DEFAULT_SEASONAL_PREFS; }
}
export function saveSeasonalPrefs(p: SeasonalPrefs) { localStorage.setItem(SEASONAL_PREFS_KEY, JSON.stringify(p)); window.dispatchEvent(new Event('sf_seasonal_prefs_changed')); }
function easterDate(y: number) { const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),month=Math.floor((h+l-7*m+114)/31),day=((h+l-7*m+114)%31)+1; return new Date(y,month-1,day); }
const fixed = (id:string,name:string,theme:string,month:number,day:number,span:number,icon:string,regions?:string[]): SeasonalEvent => ({id,name,theme,start:`${month}-${day}`,end:`${month}-${day+span}`,icon,region:regions});
function countryCode(prefs: SeasonalPrefs) { return (prefs.country || Intl.DateTimeFormat().resolvedOptions().locale.split('-')[1] || '').toUpperCase(); }
export function getSeasonalEvent(now = new Date(), prefs = loadSeasonalPrefs()): SeasonalEvent | null {
  if (!prefs.enabled) return null;
  const y=now.getFullYear(), m=now.getMonth()+1, d=now.getDate();
  const candidates: SeasonalEvent[] = [
    fixed('new-year','Nouvel An','newyear',1,1,2,'🎆'), fixed('valentine','Saint-Valentin','valentine',2,10,5,'❤️'),
    fixed('halloween','Halloween','halloween',10,25,7,'🎃'), fixed('christmas','Noël','christmas',12,1,25,'🎄'),
    fixed('diwali','Diwali','diwali',11,8,7,'🪔',['IN','NP','LK','SG','MY']),
  ];
  const easter=easterDate(y); const easterStart=new Date(easter); easterStart.setDate(easter.getDate()-3); const easterEnd=new Date(easter); easterEnd.setDate(easter.getDate()+1);
  if (now>=easterStart && now<=easterEnd) candidates.push({id:'easter',name:'Pâques',theme:'easter',start:'',end:'',icon:'🌷'});
  const pentecost=new Date(easter); pentecost.setDate(easter.getDate()+49); const pentecostStart=new Date(pentecost); pentecostStart.setDate(pentecost.getDate()-1); if(now>=pentecostStart && now<=pentecost) candidates.push({id:'pentecost',name:'Pentecôte',theme:'easter',start:'',end:'',icon:'🕊️'});
  // Dates lunaires indicatives : à confirmer localement chaque année, jamais présentées comme officielles.
  const lunar: Record<number, {ramadan:string; eid:string; tabaski:string; holi:string; chinese:string}> = {2026:{ramadan:'2-18',eid:'3-20',tabaski:'5-27',holi:'3-4',chinese:'2-17'},2027:{ramadan:'2-8',eid:'3-10',tabaski:'5-17',holi:'3-22',chinese:'2-6'},2028:{ramadan:'1-28',eid:'2-27',tabaski:'5-6',holi:'3-11',chinese:'1-26'},2029:{ramadan:'1-16',eid:'2-15',tabaski:'4-25',holi:'3-1',chinese:'2-13'},2030:{ramadan:'1-6',eid:'2-5',tabaski:'4-14',holi:'3-20',chinese:'2-3'}};
  if (lunar[y]) { for (const [id,name,theme,icon,field,days,regions] of [['holi','Holi','diwali','🎨','holi','1','IN,NP'],['chinese-new-year','Nouvel An lunaire','newyear','🏮','chinese','2','CN,SG,MY,VN']] as string[][]) { const [mm,dd]=(lunar[y] as any)[field].split('-').map(Number); const date=new Date(y,mm-1,dd); if(Math.abs((now.getTime()-date.getTime())/86400000)<=Number(days) && (prefs.regionMode==='international'||regions.split(',').includes(countryCode(prefs)))) candidates.push({id,name,theme,start:'',end:'',icon}); } }
  if (prefs.religious && lunar[y]) for (const [id,name,theme,icon] of [['ramadan','Ramadan','ramadan','🌙'],['eid','Aïd el-Fitr','eid','✨'],['tabaski','Tabaski / Aïd el-Adha','tabaski','🌙']] as string[][]) { const [mm,dd]=(lunar[y] as any)[id].split('-').map(Number); const date=new Date(y,mm-1,dd); const delta=Math.abs((now.getTime()-date.getTime())/86400000); if(delta<=(id==='ramadan'?29:2)) candidates.push({id,name,theme,start:'',end:'',icon}); }
  const country = countryCode(prefs);
  return candidates.find(e => (!e.region || prefs.regionMode==='international' || e.region.includes(country)) && (['easter','pentecost','ramadan','eid','tabaski','holi','chinese-new-year'].includes(e.id) || (()=>{const [sm,sd]=e.start.split('-').map(Number);const [em,ed]=e.end.split('-').map(Number);const n=m*100+d;return n>=sm*100+sd && n<=em*100+ed;})())) || null;
}
