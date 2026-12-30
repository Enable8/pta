// Puts the app's menu into <nav class="side" id="side">.
document.getElementById('side').innerHTML = `<div class="brand"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4.8 23V9.8a7.7 7.7 0 1 1 7.7 7.7" stroke="#191919" stroke-width="3.6"/><circle cx="12.5" cy="9.8" r="2.7" fill="#f2600c"/></svg>PTA</div>`
  + ['New project','Datasets','Models','Connectors','Training Providers','Search Providers','Sandboxes','Agents','Skills','Tools'].map((n, i) => `<a class="entry" href="#"${i ? '' : ' aria-current="page"'}><i></i>${n}</a>`).join('');
