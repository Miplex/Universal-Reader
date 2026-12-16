/** Keep the existing HTML picker on modern phones unless explicitly requested.
 * Native Android SDK is authoritative when the compatibility plugin reports it.
 */
export function legacyAndroidImport(sdk:number|undefined,ua:string){
  if(typeof sdk==='number'&&Number.isInteger(sdk)&&sdk>0)return sdk<=30
  const android=/\bAndroid\s+(\d+)(?:[.;\s)]|$)/i.exec(ua)
  return android ? Number(android[1])<=11 : false
}
