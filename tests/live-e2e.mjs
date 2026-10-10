// Live two-account E2E against mode-5c5e1. Leaves profile/creator docs + auth users; clean with firebase firestore:delete and deleting the users.
import { initializeApp } from "firebase/app";
import { getAuth, createUserWithEmailAndPassword } from "firebase/auth";
import { getFirestore, doc, setDoc, updateDoc, getDoc, getDocs, collection, query, where } from "firebase/firestore";
const R="artifacts/mode-v1"; const ok=(m)=>console.log("PASS",m);
async function mk(name){ const app=initializeApp({apiKey:"AIzaSyCsnpVZgnwx725gTLI1dGmvIgspqpRS6PI",authDomain:"mode-5c5e1.firebaseapp.com",projectId:"mode-5c5e1",appId:"1:732640249809:web:ee778ac71e7ca522ea82f0"},name); const a=getAuth(app); const d=getFirestore(app); const c=await createUserWithEmailAndPassword(a,`e2e-${name}-${Date.now()}@example.com`,"Secret123!"); return {uid:c.user.uid,d,user:c.user}; }
const A=await mk("ava"), B=await mk("ben"); ok("sign up x2");
for (const u of [A,B]) { const prof={handle:u.uid.slice(0,5),displayName:"T",onboardingComplete:true,styleTags:["Minimalist"]}; await setDoc(doc(u.d,`${R}/users/${u.uid}/profile/userInfo`),prof); await setDoc(doc(u.d,`${R}/public/data/creators/${u.uid}`),{userId:u.uid,...prof}); } ok("onboarding saved");
await setDoc(doc(A.d,`${R}/public/data/posts/pA`),{userId:A.uid,caption:"fit",likes:[],comments:[],createdAt:Date.now()}); ok("post");
await setDoc(doc(B.d,`${R}/public/data/relationships/${B.uid}__${A.uid}`),{followerId:B.uid,followingId:A.uid,createdAt:Date.now()});
await setDoc(doc(B.d,`${R}/users/${A.uid}/notifications/n1`),{type:"follow",fromUserId:B.uid,read:false}); ok("follow + notif");
await updateDoc(doc(B.d,`${R}/public/data/posts/pA`),{likes:[B.uid]}); ok("like");
await updateDoc(doc(B.d,`${R}/public/data/posts/pA`),{comments:[{userId:B.uid,text:"🔥"}]}); ok("comment");
const t="t1"; await setDoc(doc(B.d,`${R}/users/${B.uid}/messages/${t}/items/m1`),{fromUserId:B.uid,text:"hi"}); await setDoc(doc(B.d,`${R}/users/${A.uid}/messages/${t}/items/m1`),{fromUserId:B.uid,text:"hi"});
await setDoc(doc(B.d,`${R}/users/${A.uid}/messages/${t}`),{peerId:B.uid,lastText:"hi",unread:1}); const m=await getDoc(doc(A.d,`${R}/users/${A.uid}/messages/${t}/items/m1`)); if(m.data().text!=="hi")throw 1; ok("DM delivered + read by recipient");
await setDoc(doc(A.d,`${R}/public/data/stories/sA`),{userId:A.uid,expiresAt:Date.now()+864e5,viewedBy:[],createdAt:Date.now()}); await setDoc(doc(A.d,`${R}/public/data/stories/sOld`),{userId:A.uid,expiresAt:Date.now()-1,viewedBy:[]});
const live=await getDocs(query(collection(B.d,`${R}/public/data/stories`),where("expiresAt",">",Date.now()))); if(live.size!==1)throw "stories "+live.size; await updateDoc(doc(B.d,`${R}/public/data/stories/sA`),{viewedBy:[B.uid]}); ok("story w/ expiresAt filter + view");
try{ await setDoc(doc(B.d,`${R}/public/data/creators/${B.uid}`),{verified:true},{merge:true}); console.log("FAIL self-verify allowed"); }catch{ ok("self-verify blocked"); }
import("node:fs").then(fs=>fs.writeFileSync("/tmp/rt/uids.json",JSON.stringify([A.uid,B.uid]))); globalThis.__A=A;globalThis.__B=B;
// cleanup what clients may delete, then delete the auth users
const { deleteDoc } = await import("firebase/firestore");
for (const p of [`${R}/public/data/posts/pA`,`${R}/public/data/stories/sA`,`${R}/public/data/stories/sOld`]) await deleteDoc(doc(A.d,p));
await deleteDoc(doc(B.d,`${R}/public/data/relationships/${B.uid}__${A.uid}`));
for (const p of [`${R}/users/${A.uid}/notifications/n1`,`${R}/users/${A.uid}/messages/t1/items/m1`,`${R}/users/${A.uid}/messages/t1`]) await deleteDoc(doc(A.d,p));
await deleteDoc(doc(B.d,`${R}/users/${B.uid}/messages/t1/items/m1`));
console.log("UIDS",A.uid,B.uid);
setTimeout(()=>process.exit(0),1500);
