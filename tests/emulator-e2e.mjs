// Run: npx firebase emulators:exec --project demo-mode --only firestore,auth "node tests/emulator-e2e.mjs"
import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, doc, setDoc, updateDoc, getDoc, getDocs, collection, query, where } from "firebase/firestore";
const R="artifacts/mode-v1"; const ok=(m)=>console.log("PASS",m);
async function mk(name){ const app=initializeApp({apiKey:"x",projectId:"demo-mode"},name); const a=getAuth(app); connectAuthEmulator(a,"http://127.0.0.1:9099",{disableWarnings:true}); const d=getFirestore(app); connectFirestoreEmulator(d,"127.0.0.1",8080); const c=await createUserWithEmailAndPassword(a,`${name}@t.dev`,"Secret123!"); return {uid:c.user.uid,d}; }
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
process.exit(0);
