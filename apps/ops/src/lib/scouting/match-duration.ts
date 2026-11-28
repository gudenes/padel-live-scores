/** Catalog duration is H:MM. Zero, malformed and implausible values are unknown. */
export function matchDurationMinutes(value:unknown){
 if(typeof value!=='string'||!/^\d{1,2}:[0-5]\d$/.test(value))return null
 const [hours,minutes]=value.split(':').map(Number),total=hours*60+minutes
 return total>0&&total<=240?total:null
}
export function libraryDuration(value:unknown){
 const total=matchDurationMinutes(value)
 if(total===null)return null
 const hours=Math.floor(total/60),minutes=total%60
 return `${hours?`${hours}h `:''}${minutes}m`
}
