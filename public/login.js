const form=document.getElementById('login-form');
const feedback=document.getElementById('feedback');
const button=document.getElementById('login-submit');
form.addEventListener('submit',async(event)=>{
  event.preventDefault();
  button.disabled=true;
  feedback.textContent='正在驗證…';
  try {
    const response=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({password:document.getElementById('password').value})});
    const data=await response.json();
    if(!response.ok)throw new Error(data.error||'登入失敗');
    window.location.replace('/');
  }catch(error){
    feedback.textContent=error.message||'登入失敗';
    document.getElementById('password').value='';
    button.disabled=false;
  }
});
