import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {getFirestore,doc,collection,query,orderBy,limit,onSnapshot,setDoc,getDoc,addDoc,deleteDoc,serverTimestamp,Timestamp} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

// Firebase web config (public by design; access is controlled by Firestore rules)
const config={apiKey:'AIzaSyD0LKEXeddqVP00YlB9vzt-kx46NyOcL08',authDomain:'focus-study-room-bef76.firebaseapp.com',projectId:'focus-study-room-bef76',appId:'1:260663050802:web:64b5774c65eca2f5b5b22b'};

const app=initializeApp(config),auth=getAuth(app),db=getFirestore(app),$=id=>document.getElementById(id);
let me=null,joined=false,bannedUntil=0,left=0,lock;
const clean=(v,n)=>v.replace(/[^\p{L}\p{M}\p{N} ]/gu,'').replace(/(\d ?){6,}/g,'').slice(0,n).trim();
const focusing=()=>$('go').textContent==='Pause'&&!document.querySelector('[data-break][aria-pressed=true]');
const say=t=>$('count').textContent=t;

function button(list,text,label,fn){
  const li=document.createElement('li'),n=document.createElement('span'),b=document.createElement('button');
  n.textContent=text;li.append(n);
  if(label){b.textContent=label;b.onclick=()=>fn(b);li.append(b)}
  $(list).append(li);
}
async function share(){
  if(!me||!joined)return;
  try{await setDoc(doc(db,'room',me.uid),{name:clean($('name').value,30)||'Student',goal:clean($('goal').value,60),on:focusing(),at:serverTimestamp()})}
  catch(e){say('Could not join. You may be blocked.')}
}
async function leave(){
  joined=false;$('join').textContent='Join room';$('join').setAttribute('aria-pressed',false);
  if(me)await deleteDoc(doc(db,'room',me.uid));
}
const ban=(uid,ms)=>setDoc(doc(db,'bans',uid),{until:Timestamp.fromMillis(Date.now()+ms)});

$('login').onclick=()=>signInWithPopup(auth,new GoogleAuthProvider()).catch(()=>say('Sign-in failed. Try again.'));
$('join').onclick=()=>{
  if(joined)return leave();
  if(bannedUntil>Date.now())return say('You are blocked until '+new Date(bannedUntil).toLocaleString());
  joined=true;$('join').textContent='Leave room';$('join').setAttribute('aria-pressed',true);share();
};

onAuthStateChanged(auth,async user=>{
  if(!user)return;
  me=user;$('login').hidden=true;$('join').disabled=false;$('uid').textContent='Your ID: '+user.uid;
  onSnapshot(doc(db,'bans',user.uid),d=>{bannedUntil=d.exists()?d.data().until.toMillis():0;if(bannedUntil>Date.now())leave()});
  onSnapshot(query(collection(db,'room'),orderBy('at','desc'),limit(30)),snap=>{
    const here=snap.docs.filter(d=>{const t=d.data().at;return !t||Date.now()-t.toMillis()<660000});
    say(here.length+' studying now (showing up to 30)');$('peers').textContent='';
    for(const d of here){
      const p=d.data(),mine=d.id===user.uid;
      button('peers',`${p.name}${mine?' (you)':''}: ${p.goal||'studying'}${p.on?' · focusing':''}`,mine?'':'Report',async b=>{
        b.disabled=true;b.textContent='Reported';
        await addDoc(collection(db,'reports'),{target:d.id,by:user.uid,name:p.name,goal:p.goal,at:serverTimestamp()});
      });
    }
  });
  if(!(await getDoc(doc(db,'admins',user.uid))).exists())return;
  $('admin').hidden=false;
  onSnapshot(collection(db,'reports'),snap=>{
    $('reports').textContent='';
    snap.forEach(r=>{const x=r.data();button('reports',`${x.name}: ${x.goal}`,'Block 30 days',async()=>{await ban(x.target,30*864e5);await deleteDoc(doc(db,'room',x.target));await deleteDoc(r.ref)})});
  });
  onSnapshot(collection(db,'bans'),snap=>{
    $('bans').textContent='';
    snap.forEach(b=>button('bans',b.id,'Unblock',()=>deleteDoc(b.ref)));
  });
});

for(const id of ['go','reset','modes'])$(id).addEventListener('click',async()=>{
  share();
  try{if(focusing())lock=await navigator.wakeLock?.request('screen');else await lock?.release()}catch(e){}
});
$('name').onchange=share;$('goal').addEventListener('change',share);
setInterval(share,300000);

document.addEventListener('visibilitychange',async()=>{
  if(document.hidden){left=joined&&focusing()?Date.now():0;return}
  if(!left||Date.now()-left<10000)return;
  left=0;
  const key='strikes'+new Date().toDateString(),n=+localStorage.getItem(key)+1;
  localStorage.setItem(key,n);
  if(n<3)return alert(`Warning ${n} of 2: stay on the study tab.`);
  localStorage.removeItem(key);
  await leave();await ban(me.uid,864e5);
  alert('You are blocked from the room for 24 hours. Timer and tools still work.');
});
