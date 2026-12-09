export function strongPassword(password:string){return password.length>=12&&/[a-z]/.test(password)&&/[A-Z]/.test(password)&&/[0-9]/.test(password)&&/[^a-zA-Z0-9]/.test(password);}
export function publicSignupRole(role:string){return role==='gonullu'?'gonullu':'yolcu';}
