// 분야 찾기, 브랜드 찾기, 지난번에 본 분야, 링크 복사. 데이터 호출은 없다(빌드할 때 서버에서 받아 둔다).
(function () {
  var norm = function (t) { return (t || '').replace(/\s+/g, '').toLowerCase(); };
  var store = {
    get: function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };

  var q = document.getElementById('q');
  if (q) {
    var cards = Array.prototype.slice.call(document.querySelectorAll('#all .card'));
    var empty = document.getElementById('empty');
    var run = function () {
      var v = norm(q.value), shown = 0;
      cards.forEach(function (c) {
        var ok = !v || norm(c.getAttribute('data-name')).indexOf(v) !== -1;
        c.hidden = !ok;
        if (ok) shown++;
      });
      empty.hidden = shown > 0;
      if (v && shown) document.getElementById('all').scrollIntoView({ block: 'start' });
    };
    q.addEventListener('input', function () { if (!q.value) run(); });
    q.addEventListener('keydown', function (e) { if (e.key === 'Enter') run(); });
    document.getElementById('go').addEventListener('click', run);
  }

  var bq = document.getElementById('bq');
  if (bq) {
    var items = Array.prototype.slice.call(document.querySelectorAll('#bres li'));
    var bempty = document.getElementById('bempty');
    bq.addEventListener('input', function () {
      var v = norm(bq.value), shown = 0;
      items.forEach(function (li) {
        var ok = v && norm(li.firstChild.getAttribute('data-name')).indexOf(v) !== -1 && shown < 8;
        li.hidden = !ok;
        if (ok) shown++;
      });
      bempty.hidden = !v || shown > 0;
    });
  }

  var seen = document.getElementById('seen');
  if (seen) store.set('sseollim:last', { key: seen.getAttribute('data-key'), name: seen.getAttribute('data-name') });
  var last = document.getElementById('last');
  var lv = last && store.get('sseollim:last');
  if (lv && lv.key) {
    var a = document.createElement('a');
    a.href = './c/' + encodeURIComponent(lv.key) + '.html';
    a.textContent = lv.name + ' 이번 주 결과 보기';
    last.textContent = '지난번에 본 분야: ';
    last.appendChild(a);
    last.hidden = false;
  }

  var share = document.querySelector('[data-share]');
  if (share) {
    share.addEventListener('click', function () {
      var label = share.textContent;
      var done = function () { share.textContent = '링크를 복사했어요'; setTimeout(function () { share.textContent = label; }, 2000); };
      if (navigator.clipboard) navigator.clipboard.writeText(location.href).then(done, function () { share.textContent = '주소창의 링크를 복사해 주세요'; });
      else share.textContent = '주소창의 링크를 복사해 주세요';
    });
  }
})();
