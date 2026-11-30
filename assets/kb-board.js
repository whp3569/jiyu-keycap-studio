/* ==========================================================================
   KB BOARD — 동작 (저장은 이 브라우저의 localStorage에만)
   ========================================================================== */
(function(){
  "use strict";
  var KEY = "cafe-keycap-board-demo-v2";
  /* 예시 화면: 별도 PIN을 두지 않는다. 실제 잠금은 /admin/ 서버 인증이 한다. */
  var BASE_REV = 36;
  var MAX_TXT = 50, MAX_REPLY = 80;
  var EMOJIS = ["☕","🍓","🥐","🍰","😊","✨","📖","🎧","🌷"];
  var PHOTO_EMO = ["☕","🍓","🥐","🍰","🌼","🐣","🎧","📖"];

  var $ = function(id){ return document.getElementById(id); };
  var $$ = function(sel, root){ return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var state = { posts: [], sort: "new", view: "guest", filter: "all", rating: 5,
                detailId: null, confirmId: null, pin: "" };

  /* ---------------- seed ---------------- */
  function seed(){
    var now = Date.now(), m = 60000;
    return [
      {id:"p1", author:"owner", emoji:"☕", nick:"사장님", hearts:null,
       html:'<b>이번 주 금요일</b>, 시그니처 <font size="5">딸기라떼 2+1</font><br>오후 2시부터 5시까지예요. 놀러 오세요! 🌷',
       images:[], ts:now-21*m, reply:"", replyHtml:"", hidden:false, secret:false},
      {id:"p2", author:"guest", emoji:"🍓", nick:"딸기좋아", hearts:5,
       html:"딸기라떼가 진짜 딸기맛이에요 🍓 또 올게요!", images:[], ts:now-3*m,
       reply:"다음엔 딸기 듬뿍 넣어 드릴게요. 또 오세요!", replyHtml:"다음엔 딸기 듬뿍 넣어 드릴게요. 또 오세요!", hidden:false, secret:false},
      {id:"p3", author:"guest", emoji:"📖", nick:"창가자리", hearts:5,
       html:"여기 창가 자리 국룰… 책 읽기 딱이에요 📖", images:[], ts:now-16*m,
       reply:"창가 자리 콕 집어 주시니 뿌듯해요. 오늘도 좋은 하루 보내세요!", replyHtml:"창가 자리 콕 집어 주시니 뿌듯해요. 오늘도 좋은 하루 보내세요!", hidden:false, secret:false},
      {id:"p4", author:"guest", emoji:"🙈", nick:"몰래", hearts:5,
       html:"사장님한테만! 다음 주에 깜짝 상차림 부탁드려요 🙏", images:[], ts:now-24*m,
       reply:"", replyHtml:"", hidden:false, secret:true},
      {id:"p5", author:"guest", emoji:"🎧", nick:"노래저장", hearts:4,
       html:"오늘 나온 노래 뭐예요? 플레이리스트 저장하고 갑니다 🎧", images:[], ts:now-47*m,
       reply:"오늘은 재즈 모음이었어요! 다음에 목록 알려 드릴게요 :)", replyHtml:"오늘은 재즈 모음이었어요! 다음에 목록 알려 드릴게요 :)", hidden:false, secret:false},
      {id:"p6", author:"guest", emoji:"🥐", nick:"겉바속촉", hearts:5,
       html:"크루아상 겉바속촉 인정합니다 🥐 커피랑 찰떡", images:[], ts:now-78*m,
       reply:"", replyHtml:"", hidden:false, secret:false},
      {id:"p7", author:"guest", emoji:"🔌", nick:"숙제중", hearts:4,
       html:"숙제하러 왔는데 집중 잘 돼요! 콘센트 자리 감사합니다", images:[], ts:now-132*m,
       reply:"언제든 오세요. 조용한 자리 남겨 둘게요 📚", replyHtml:"언제든 오세요. 조용한 자리 남겨 둘게요 📚", hidden:false, secret:false},
      {id:"p8", author:"guest", emoji:"☕", nick:"아아두잔", hearts:5,
       html:"단골 등록하고 갑니다. 아아 두 잔이요 ☕", images:[], ts:now-196*m,
       reply:"", replyHtml:"", hidden:false, secret:false},
      {id:"p9", author:"guest", emoji:"🍰", nick:"비오는날", hearts:4,
       html:"비 오는 날엔 여기. 창밖 보면서 케이크 먹기 최고", images:[], ts:now-305*m,
       reply:"", replyHtml:"", hidden:false, secret:false},
      {id:"p10", author:"guest", emoji:"🐣", nick:"첫방문", hearts:5,
       html:"사장님이 웃으시니까 커피가 더 맛있는 느낌 ㅎㅎ 또 올게요", images:[], ts:now-372*m,
       reply:"첫 방문 감사해요! 다음엔 쿠키 하나 서비스로 드릴게요 🍪", replyHtml:"첫 방문 감사해요! 다음엔 쿠키 하나 서비스로 드릴게요 🍪", hidden:false, secret:false},
      {id:"p11", author:"guest", emoji:"😶", nick:"지나가던", hearts:1,
       html:"여기 별로예요 다른 데 가세요", images:[], ts:now-410*m,
       reply:"", replyHtml:"", hidden:true, secret:false}
    ];
  }

  function load(){
    try{
      var raw = localStorage.getItem(KEY);
      if (raw){
        var arr = JSON.parse(raw);
        if (Array.isArray(arr) && arr.length) return arr;
      }
    }catch(e){}
    return seed();
  }
  function save(){
    try{ localStorage.setItem(KEY, JSON.stringify(state.posts)); }catch(e){}
  }

  /* ---------------- helpers ---------------- */
  function ago(ts){
    var d = Math.max(0, Date.now() - ts) / 60000;
    if (d < 1) return "방금";
    if (d < 60) return Math.floor(d) + "분 전";
    if (d < 1440) return Math.floor(d / 60) + "시간 전";
    return Math.floor(d / 1440) + "일 전";
  }
  function esc(s){
    return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){
      return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];
    });
  }
  function heartsHTML(n){
    var out = "";
    for (var i = 1; i <= 5; i++) out += '<span class="' + (i <= n ? "" : "off") + '">♥</span>';
    return out;
  }
  function textOf(html){
    var d = document.createElement("div");
    d.innerHTML = String(html || "").replace(/<br\s*\/?>/gi, " ");
    return (d.textContent || "").replace(/\s+/g, " ").trim();
  }

  var ALLOWED = { B:1, STRONG:1, I:1, EM:1, U:1, BR:1, DIV:1, P:1, SPAN:1, FONT:1 };
  function sanitize(html){
    function clean(node){
      var frag = document.createDocumentFragment();
      Array.prototype.forEach.call(node.childNodes, function(n){
        if (n.nodeType === 3){ frag.appendChild(document.createTextNode(n.nodeValue)); return; }
        if (n.nodeType !== 1) return;
        var tag = n.tagName;
        if (tag === "BR"){ frag.appendChild(document.createElement("br")); return; }
        if (!ALLOWED[tag]){ frag.appendChild(clean(n)); return; }
        var el = document.createElement(tag.toLowerCase());
        if (tag === "FONT"){
          var sz = n.getAttribute("size");
          if (sz && /^[1-7]$/.test(sz)) el.setAttribute("size", sz);
        }
        if (tag === "SPAN"){
          var fs = n.style.fontSize, fw = n.style.fontWeight, fst = n.style.fontStyle;
          if (fs && /^(\d+(\.\d+)?)(px|em|%)$/.test(fs)) el.style.fontSize = fs;
          if (fw === "bold" || fw === "700") el.style.fontWeight = "700";
          if (fst === "italic") el.style.fontStyle = "italic";
        }
        el.appendChild(clean(n));
        frag.appendChild(el);
      });
      return frag;
    }
    var t = document.createElement("template");
    t.innerHTML = String(html || "");
    if (!t.content.textContent.trim() && !/<br/i.test(t.innerHTML || "")) return "";
    var d = document.createElement("div");
    d.appendChild(clean(t.content));
    return d.innerHTML;
  }

  function toast(msg){
    var t = $("kbToast");
    t.textContent = msg;
    t.classList.add("is-on");
    clearTimeout(toast._t);
    toast._t = setTimeout(function(){ t.classList.remove("is-on"); }, 2000);
  }

  /* ---------------- editors ---------------- */
  var editors = {};
  function initEditor(box){
    var key = box.dataset.kbed;
    var area = box.querySelector(".kb-edarea");
    var thumbs = box.querySelector(".kb-edthumbs");
    var bar = box.querySelector(".kb-edbar");
    var pop = box.querySelector(".kb-emopop");
    var api = { area: area, thumbs: thumbs, imgs: [], limit: parseInt(box.dataset.limit || "3", 10) };
    editors[key] = api;

    var sizes = ["3","4","5","6"], sizeIdx = 1;

    bar.addEventListener("mousedown", function(e){
      if (e.target.closest("[data-cmd]")) e.preventDefault();
    });
    bar.addEventListener("click", function(e){
      var b = e.target.closest("[data-cmd]");
      if (!b) return;
      var cmd = b.dataset.cmd;
      if (cmd === "emoji"){ pop.hidden = !pop.hidden; return; }
      pop.hidden = true;
      area.focus();
      try{
        if (cmd === "bold") document.execCommand("bold");
        else if (cmd === "italic") document.execCommand("italic");
        else if (cmd === "underline") document.execCommand("underline");
        else if (cmd === "size-up" || cmd === "size-down"){
          sizeIdx = Math.max(0, Math.min(sizes.length - 1, sizeIdx + (cmd === "size-up" ? 1 : -1)));
          document.execCommand("fontSize", false, sizes[sizeIdx]);
        }
      }catch(err){}
      updatePlaceholder(area);
      if (key === "g") updateCounter();
    });

    EMOJIS.forEach(function(em){
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = em;
      b.setAttribute("aria-label", em);
      b.addEventListener("click", function(){
        area.focus();
        try{ document.execCommand("insertText", false, em); }catch(err){ area.textContent += em; }
        pop.hidden = true;
        updatePlaceholder(area);
        if (key === "g") updateCounter();
      });
      pop.appendChild(b);
    });

    area.addEventListener("input", function(){
      updatePlaceholder(area);
      if (key === "g") updateCounter();
    });
    area.addEventListener("focus", function(){ pop.hidden = true; });
    area.addEventListener("paste", function(e){
      e.preventDefault();
      var t = (e.clipboardData || window.clipboardData).getData("text/plain");
      try{ document.execCommand("insertText", false, t); }
      catch(err){ area.textContent += t; }
      updatePlaceholder(area);
      if (key === "g") updateCounter();
    });

    var file = box.querySelector('input[type=file]');
    if (file){
      file.addEventListener("change", function(){
        var files = Array.prototype.slice.call(file.files || []);
        files.forEach(function(f){
          if (!/^image\//.test(f.type)) return;
          if (api.imgs.length >= api.limit){ toast("사진은 " + api.limit + "장까지예요"); return; }
          compress(f, function(dataUrl){
            if (api.imgs.length >= api.limit) return;
            api.imgs.push(dataUrl);
            renderThumbs(api);
          });
        });
        file.value = "";
      });
    }
    updatePlaceholder(area);
  }

  function updatePlaceholder(area){
    area.classList.toggle("is-empty", !area.textContent.trim());
  }

  function renderThumbs(api){
    api.thumbs.innerHTML = "";
    api.imgs.forEach(function(src, i){
      var d = document.createElement("div");
      d.className = "kb-thumb";
      d.innerHTML = '<img alt="첨부 사진 ' + (i + 1) + '" src="' + src + '">' +
                    '<button class="rm" type="button" aria-label="사진 빼기">✕</button>';
      d.querySelector(".rm").addEventListener("click", function(){
        api.imgs.splice(i, 1);
        renderThumbs(api);
      });
      api.thumbs.appendChild(d);
    });
  }

  function compress(file, cb){
    var reader = new FileReader();
    reader.onload = function(){
      var img = new Image();
      img.onload = function(){
        var max = 520;
        var s = Math.min(1, max / Math.max(img.width, img.height));
        var c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * s));
        c.height = Math.max(1, Math.round(img.height * s));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        try{ cb(c.toDataURL("image/jpeg", 0.72)); }catch(e){ cb(img.src); }
      };
      img.onerror = function(){ cb(reader.result); };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  /* ---------------- render ---------------- */
  function renderHearts(){
    var box = $("kbHearts");
    box.innerHTML = "";
    for (var i = 1; i <= 5; i++){
      var b = document.createElement("button");
      b.type = "button";
      b.className = i <= state.rating ? "on" : "";
      b.textContent = "♥";
      b.dataset.v = i;
      b.setAttribute("aria-label", i + "점");
      b.setAttribute("aria-pressed", i <= state.rating ? "true" : "false");
      box.appendChild(b);
    }
  }
  function updateCounter(){
    var ed = editors.g;
    if (!ed) return;
    var n = textOf(ed.area.innerHTML).length;
    var c = $("kbCharCnt");
    c.textContent = n + "/" + MAX_TXT;
    c.classList.toggle("over", n > MAX_TXT);
  }

  function badges(p){
    var out = "";
    if (p.author === "owner") out += '<span class="kb-badge">공지</span>';
    if (p.secret) out += '<span class="kb-badge is-lock">🔒</span>';
    if (p.hidden) out += '<span class="kb-badge is-hide">숨김</span>';
    return out;
  }

  function renderGuest(){
    var visible = state.posts.filter(function(p){ return !p.hidden; });
    var notices = visible.filter(function(p){ return p.author === "owner"; })
                         .sort(function(a, b){ return b.ts - a.ts; });
    var rest = visible.filter(function(p){ return p.author !== "owner"; });
    if (state.sort === "heart"){
      rest.sort(function(a, b){ return (b.hearts || 0) - (a.hearts || 0) || b.ts - a.ts; });
    }else{
      rest.sort(function(a, b){ return b.ts - a.ts; });
    }
    var list = notices.concat(rest);

    var grid = $("kbGrid");
    grid.innerHTML = "";
    if (!list.length){
      grid.innerHTML = '<div class="kb-empty">아직 후기가 없어요.<br>첫 후기를 남겨 주세요 :)</div>';
    }
    list.forEach(function(p, i){
      var el = document.createElement("button");
      el.type = "button";
      el.dataset.id = p.id;
      el.className = "kb-rv" + (p.author === "owner" ? " is-full is-notice" : "") +
                     (Date.now() - p.ts < 90000 ? " is-fresh" : "");
      el.style.animationDelay = Math.min(i * 40, 320) + "ms";
      el.setAttribute("aria-label", p.nick + "님의 글. 눌러서 보기");

      var h = '<div class="kb-rv-top">' +
          '<span class="kb-rv-av" aria-hidden="true">' + esc(p.emoji) + "</span>" +
          '<span class="kb-rv-nick">' + esc(p.nick) + "</span>" +
          (p.author === "owner" ? '<span class="kb-rv-tag">사장님</span>' : "") +
          (p.secret ? '<span class="kb-rv-tag">🔒</span>' : "") +
          '<span class="kb-rv-ago">' + esc(ago(p.ts)) + "</span>" +
        "</div>";
      if (p.hearts) h += '<div class="kb-rv-hearts" aria-hidden="true">' + heartsHTML(p.hearts) + "</div>";
      if (p.secret){
        h += '<p class="kb-rv-txt is-locked">비밀글로 남긴 후기예요</p>';
      }else{
        h += '<p class="kb-rv-txt">' + sanitize(p.html) + "</p>";
        if (p.images && p.images.length){
          h += '<div class="kb-rv-imgs">';
          p.images.slice(0, 2).forEach(function(src){
            h += '<span><img alt="" src="' + src + '"></span>';
          });
          if (p.images.length > 2) h += '<span class="more">+' + (p.images.length - 2) + "</span>";
          h += "</div>";
        }
      }
      if (p.replyHtml) h += '<div class="kb-ow"><b>사장님</b>' + sanitize(p.replyHtml) + "</div>";
      el.innerHTML = h;
      grid.appendChild(el);
    });

    var guests = state.posts.filter(function(p){ return p.author === "guest" && !p.hidden; });
    $("kbListCnt").textContent = visible.length;
    $("kbStRev").innerHTML = (BASE_REV + guests.length) + '<span class="u">개</span>';
    var sum = 0; guests.forEach(function(p){ sum += p.hearts || 0; });
    $("kbStAvg").innerHTML = '<span class="hh">♥</span>' + (guests.length ? (sum / guests.length).toFixed(1) : "0.0");
  }

  function renderAdmin(){
    var list = state.posts.slice();
    list.sort(function(a, b){
      if ((a.author === "owner") !== (b.author === "owner")) return a.author === "owner" ? -1 : 1;
      return b.ts - a.ts;
    });
    if (state.filter === "wait"){
      list = list.filter(function(p){ return p.author === "guest" && !p.hidden && !p.replyHtml; });
    }else if (state.filter === "secret"){
      list = list.filter(function(p){ return p.secret; });
    }else if (state.filter === "hidden"){
      list = list.filter(function(p){ return p.hidden; });
    }

    var box = $("kbMList");
    box.innerHTML = "";
    if (!list.length) box.innerHTML = '<div class="kb-empty">해당하는 글이 없어요.</div>';

    list.forEach(function(p, i){
      var row = document.createElement("div");
      row.className = "kb-row" + (p.hidden ? " is-hidden" : "");
      row.dataset.id = p.id;
      row.tabIndex = 0;
      row.setAttribute("role", "button");
      row.style.animationDelay = Math.min(i * 30, 240) + "ms";
      var preview = textOf(p.html) || (p.images.length ? "사진 " + p.images.length + "장" : "(내용 없음)");
      var tags = badges(p);
      if (p.author === "guest" && !p.hidden && !p.replyHtml) tags += '<span class="kb-badge is-wait">답글 대기</span>';

      row.innerHTML =
        '<div class="kb-row-top">' +
          '<span class="kb-row-av" aria-hidden="true">' + esc(p.emoji) + "</span>" +
          '<span class="kb-row-nick">' + esc(p.nick) + "</span>" +
          '<span class="kb-row-time">' + esc(ago(p.ts)) + "</span>" +
          '<span class="kb-badges">' + tags + "</span>" +
        "</div>" +
        '<div class="kb-row-txt">' + (p.secret ? "🔒 " : "") + esc(preview) + "</div>" +
        '<div class="kb-row-acts">' +
          '<button class="kb-act is-primary" type="button" data-act="reply">💬 답글</button>' +
          '<button class="kb-act" type="button" data-act="hide">' + (p.hidden ? "👁 보이기" : "🙈 숨김") + "</button>" +
          '<button class="kb-act is-danger" type="button" data-act="del">🗑 삭제</button>' +
        "</div>";
      box.appendChild(row);
    });

    var guests = state.posts.filter(function(p){ return p.author === "guest" && !p.hidden; });
    var start = new Date(); start.setHours(0, 0, 0, 0);
    var today = guests.filter(function(p){ return p.ts >= start.getTime(); }).length;
    var wait = guests.filter(function(p){ return !p.replyHtml; }).length;
    var sum = 0; guests.forEach(function(p){ sum += p.hearts || 0; });
    $("kbMToday").innerHTML = today + '<span class="u">개</span>';
    $("kbMWait").innerHTML = wait + '<span class="u">개</span>';
    $("kbMAvg").innerHTML = '<span class="hh">♥</span>' + (guests.length ? (sum / guests.length).toFixed(1) : "0.0");
    $("kbMCnt").textContent = state.posts.length;
  }

  function renderAll(){ renderGuest(); renderAdmin(); }

  /* ---------------- guest actions ---------------- */
  function addGuest(){
    var ed = editors.g;
    var html = sanitize(ed.area.innerHTML);
    var text = textOf(html);
    if (!text && !ed.imgs.length){ toast("한 줄만 적어 주세요"); ed.area.focus(); return; }
    if (text.length > MAX_TXT){ toast(MAX_TXT + "자까지만 남길 수 있어요"); return; }
    var nick = $("kbNick").value.trim().slice(0, 8) || "익명 손님";
    state.posts.unshift({
      id: "u" + Date.now(),
      author: "guest",
      emoji: PHOTO_EMO[Math.floor(Math.random() * PHOTO_EMO.length)],
      nick: nick, hearts: state.rating, html: html, images: ed.imgs.slice(),
      ts: Date.now(), reply: "", replyHtml: "",
      hidden: false, secret: $("kbSecret").checked
    });
    save();
    ed.area.innerHTML = ""; ed.imgs = []; renderThumbs(ed);
    $("kbNick").value = ""; $("kbSecret").checked = false;
    state.rating = 5; renderHearts();
    updatePlaceholder(ed.area); updateCounter();
    state.sort = "new"; syncSort();
    renderAll();
    $("kbGFeed").scrollTop = 0;
    toast("후기를 남겼어요! 고마워요 :)");
  }

  function syncSort(){
    $$(".kb-chip[data-sort]").forEach(function(c){
      c.classList.toggle("active", c.dataset.sort === state.sort);
    });
  }

  /* ---------------- detail ---------------- */
  function findPost(id){
    for (var i = 0; i < state.posts.length; i++) if (state.posts[i].id === id) return state.posts[i];
    return null;
  }

  function openDetail(id, focusReply){
    var p = findPost(id);
    if (!p) return;
    state.detailId = id;
    var admin = state.view === "admin";
    $("kbDtAv").textContent = p.emoji;
    $("kbDtNick").textContent = p.nick;
    $("kbDtSub").textContent = ago(p.ts) + (p.hearts ? " · ♥ " + p.hearts : "");
    $("kbDtBadges").innerHTML = badges(p);
    var masked = p.secret && !admin;
    $("kbDtBody").innerHTML = masked
      ? '<span class="masked">비밀글이라 내용은 사장님만 볼 수 있어요.</span>'
      : sanitize(p.html);
    var imgs = masked ? [] : (p.images || []);
    $("kbDtImgs").innerHTML = imgs.map(function(src){ return '<img alt="첨부 사진" src="' + src + '">'; }).join("");
    $("kbDtImgs").hidden = !imgs.length;
    $("kbDtReply").hidden = !p.replyHtml;
    $("kbDtReplyBody").innerHTML = sanitize(p.replyHtml || "");

    var showAdmin = admin && p.author !== "owner";
    $("kbDtAdmin").hidden = !showAdmin;
    if (showAdmin){
      editors.r.area.innerHTML = p.replyHtml || "";
      updatePlaceholder(editors.r.area);
      $("kbDtHide").textContent = p.hidden ? "👁 다시 보이기" : "🙈 숨김";
    }
    showSheet("kbDtSheet", true);
    if (showAdmin && focusReply) setTimeout(function(){ editors.r.area.focus(); }, 260);
  }

  function saveReply(){
    var p = findPost(state.detailId);
    if (!p) return;
    var html = sanitize(editors.r.area.innerHTML);
    var t = textOf(html);
    if (!t){ toast("답글을 한 줄 적어 주세요"); editors.r.area.focus(); return; }
    p.replyHtml = html; p.reply = t.slice(0, MAX_REPLY);
    save(); renderAll();
    showSheet("kbDtSheet", false);
    toast("사장님 답글을 남겼어요");
  }

  function toggleHide(id){
    var p = findPost(id);
    if (!p) return;
    p.hidden = !p.hidden;
    save(); renderAll();
    if (state.detailId === id){
      $("kbDtHide").textContent = p.hidden ? "👁 다시 보이기" : "🙈 숨김";
      $("kbDtBadges").innerHTML = badges(p);
    }
    toast(p.hidden ? "손님 화면에서 숨겼어요" : "다시 보이게 했어요");
  }

  function askDelete(id){
    var p = findPost(id);
    if (!p) return;
    state.confirmId = id;
    var t = textOf(p.html);
    $("kbCfText").textContent = (t || "사진 글").slice(0, 26) + (t.length > 26 ? "…" : "");
    showSheet("kbCfSheet", true);
  }

  function doDelete(){
    var id = state.confirmId;
    state.posts = state.posts.filter(function(p){ return p.id !== id; });
    state.confirmId = null;
    save(); renderAll();
    showSheet("kbCfSheet", false);
    showSheet("kbDtSheet", false);
    toast("글을 삭제했어요");
  }

  /* ---------------- owner write ---------------- */
  function postOwner(){
    var ed = editors.o;
    var html = sanitize(ed.area.innerHTML);
    var t = textOf(html);
    if (!t && !ed.imgs.length){ toast("내용을 적어 주세요"); ed.area.focus(); return; }
    state.posts.unshift({
      id: "o" + Date.now(), author: "owner", emoji: "☕", nick: "사장님",
      hearts: null, html: html, images: ed.imgs.slice(), ts: Date.now(),
      reply: "", replyHtml: "", hidden: false, secret: false
    });
    save();
    ed.area.innerHTML = ""; ed.imgs = []; renderThumbs(ed);
    updatePlaceholder(ed.area);
    showSheet("kbWrSheet", false);
    renderAll();
    switchView("guest");
    $("kbGFeed").scrollTop = 0;
    toast("손님 화면 맨 위에 올라갔어요");
  }

  /* ---------------- sheets / views ---------------- */
  function showSheet(id, on){
    var s = $(id);
    s.classList.toggle("is-on", on);
    s.setAttribute("aria-hidden", on ? "false" : "true");
  }

  function switchView(v){
    state.view = v;
    $("kbGuest").hidden = v !== "guest";
    $("kbAdmin").hidden = v !== "admin";
  }

  /* ---------------- PIN ---------------- */
  function renderPin(){
    var dots = $("kbPinDots").children;
    for (var i = 0; i < dots.length; i++) dots[i].classList.toggle("on", i < state.pin.length);
    $("kbPinDots").setAttribute("aria-label", "PIN 입력 " + state.pin.length + "/4");
  }
  function openPin(){
    state.pin = "";
    renderPin();
    showSheet("kbPinSheet", true);
  }
  function closePin(){
    state.pin = "";
    renderPin();
    showSheet("kbPinSheet", false);
  }
  function pinKey(k){
    if (k === "clear"){ state.pin = ""; renderPin(); return; }
    if (k === "back"){ state.pin = state.pin.slice(0, -1); renderPin(); return; }
    if (state.pin.length >= 4) return;
    state.pin += k;
    renderPin();
    if (state.pin.length === 4){
      setTimeout(function(){
        closePin();
        switchView("admin");
        toast("관련자용 화면으로 들어왔어요");
      }, 140);
    }
  }

  /* ---------------- csv ---------------- */
  function exportCsv(){
    var rows = [["번호","시간","구분","닉네임","별점","비밀글","숨김","내용","사장님답글","사진수"]];
    state.posts.slice().sort(function(a, b){ return a.ts - b.ts; }).forEach(function(p, i){
      var d = new Date(p.ts);
      var pad = function(n){ return (n < 10 ? "0" : "") + n; };
      rows.push([
        i + 1,
        d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()),
        p.author === "owner" ? "사장님" : "손님",
        p.nick, p.hearts || "", p.secret ? "Y" : "", p.hidden ? "Y" : "",
        textOf(p.html), textOf(p.replyHtml), (p.images || []).length
      ]);
    });
    var csv = "\ufeff" + rows.map(function(r){
      return r.map(function(c){ return '"' + String(c).replace(/"/g, '""') + '"'; }).join(",");
    }).join("\r\n");
    var blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    var d = new Date(), pad = function(n){ return (n < 10 ? "0" : "") + n; };
    a.href = url;
    a.download = "cafe-board-" + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function(){ URL.revokeObjectURL(url); }, 1500);
    $("kbSyncSub").classList.remove("is-off");
    $("kbSyncNote").textContent = "방금 CSV를 받았어요 · 이 기기에서만 (서버 전송 없음)";
    toast("CSV로 내보냈어요 · 서버로 보내지 않아요");
  }

  /* ---------------- wiring ---------------- */
  $("kbHearts").addEventListener("click", function(e){
    var b = e.target.closest("button");
    if (!b) return;
    state.rating = parseInt(b.dataset.v, 10) || 5;
    renderHearts();
  });
  $("kbSend").addEventListener("click", addGuest);
  $("kbReset").addEventListener("click", function(){
    state.posts = seed();
    save(); renderAll();
    $("kbGFeed").scrollTop = 0;
    toast("샘플 데이터로 되돌렸어요");
  });

  $("kbGrid").addEventListener("click", function(e){
    var c = e.target.closest(".kb-rv");
    if (c) openDetail(c.dataset.id, false);
  });

  $$(".kb-chip[data-sort]").forEach(function(c){
    c.addEventListener("click", function(){ state.sort = c.dataset.sort; syncSort(); renderGuest(); });
  });
  $$(".kb-chip[data-filter]").forEach(function(c){
    c.addEventListener("click", function(){
      state.filter = c.dataset.filter;
      $$(".kb-chip[data-filter]").forEach(function(x){ x.classList.toggle("active", x === c); });
      renderAdmin();
    });
  });

  $("kbMList").addEventListener("click", function(e){
    var act = e.target.closest("[data-act]");
    var row = e.target.closest(".kb-row");
    if (!row) return;
    if (act){
      e.stopPropagation();
      var id = row.dataset.id;
      if (act.dataset.act === "reply") openDetail(id, true);
      else if (act.dataset.act === "hide") toggleHide(id);
      else if (act.dataset.act === "del") askDelete(id);
      return;
    }
    openDetail(row.dataset.id, false);
  });
  $("kbMList").addEventListener("keydown", function(e){
    if (e.key !== "Enter" && e.key !== " ") return;
    var row = e.target.closest(".kb-row");
    if (row && !e.target.closest("[data-act]")){ e.preventDefault(); openDetail(row.dataset.id, false); }
  });

  $("kbDtClose").addEventListener("click", function(){ showSheet("kbDtSheet", false); });
  $("kbDtSave").addEventListener("click", saveReply);
  $("kbDtHide").addEventListener("click", function(){ if (state.detailId) toggleHide(state.detailId); });
  $("kbDtDel").addEventListener("click", function(){ if (state.detailId) askDelete(state.detailId); });
  $("kbCfNo").addEventListener("click", function(){ showSheet("kbCfSheet", false); });
  $("kbCfYes").addEventListener("click", doDelete);

  $("kbToGuest").addEventListener("click", function(){ switchView("guest"); });

  $("kbWriteBtn").addEventListener("click", function(){
    editors.o.area.innerHTML = ""; editors.o.imgs = []; renderThumbs(editors.o);
    updatePlaceholder(editors.o.area);
    showSheet("kbWrSheet", true);
    setTimeout(function(){ editors.o.area.focus(); }, 260);
  });
  $("kbWrClose").addEventListener("click", function(){ showSheet("kbWrSheet", false); });
  $("kbWrCancel").addEventListener("click", function(){ showSheet("kbWrSheet", false); });
  $("kbWrPost").addEventListener("click", postOwner);

  $("kbCsvBtn").addEventListener("click", exportCsv);

  $("kbQrBtn").addEventListener("click", function(){ showSheet("kbQrSheet", true); });
  $("kbQrRow").addEventListener("click", function(){ showSheet("kbQrSheet", true); });
  $("kbQrClose").addEventListener("click", function(){ showSheet("kbQrSheet", false); });
  $("kbQrOk").addEventListener("click", function(){ showSheet("kbQrSheet", false); });

  $("kbAdminLink").addEventListener("click", openPin);
  $("kbPinClose").addEventListener("click", closePin);
  $("kbKeypad").addEventListener("click", function(e){
    var b = e.target.closest("[data-k]");
    if (b) pinKey(b.dataset.k);
  });

  $$(".kb-sh").forEach(function(s){
    s.addEventListener("click", function(e){ if (e.target === s) showSheet(s.id, false); });
  });

  /* ---------------- boot ---------------- */
  $$(".kb-ed").forEach(initEditor);
  state.posts = load();

  /* 통합 홈페이지의 공용 계정(로그인 한 번)이 있으면 그 닉네임으로 씁니다.
     회원가입/로그인 없이, 없으면 '익명 손님'으로 남겨요. */
  if (window.KB_SHARED_USER && window.KB_SHARED_USER.nick){
    var nickEl = $("kbNick");
    nickEl.value = String(window.KB_SHARED_USER.nick).slice(0, 8);
    nickEl.readOnly = true;
    nickEl.title = "로그인한 닉네임으로 남겨요";
  }
  renderHearts();
  renderAll();
  updateCounter();
  if (!localStorage.getItem(KEY)) save();
  setInterval(function(){ renderAll(); }, 60000);

  /* ---- 통합 홈페이지 제어용 (운영자 모드 연동 + 홈 요약) ---- */
  window.KB_BOARD = {
    enterAdmin: function(){ closePin(); switchView("admin"); },
    exitAdmin: function(){ switchView("guest"); },
    view: function(){ return state.view; },
    latest: function(n){
      return state.posts.filter(function(p){ return !p.hidden && !p.secret; })
        .slice().sort(function(a,b){ return (b.ts||0) - (a.ts||0); }).slice(0, n || 4)
        .map(function(p){ return {id:p.id, nick:p.nick, author:p.author, emoji:p.emoji,
          hearts:p.hearts, html:p.html, ts:p.ts, reply:p.reply}; });
    },
    count: function(){ return state.posts.filter(function(p){ return !p.hidden; }).length; }
  };
  var _kbRenderAll = renderAll;
  renderAll = function(){ _kbRenderAll(); try{ if (window.CF && CF.render) CF.render(); }catch(e){} };

})();
