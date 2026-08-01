   
                                                     
  
                                                                           
                                                                        
                                                                             
                                                                             
                                                                         
                       
   
export const OPS_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Strata operations</title>
<style>
  :root {
    color-scheme: light dark;
    --bg: #f6f7f9; --surface: #ffffff; --ink: #1b2430; --muted: #5b6675;
    --line: #d8dee6; --accent: #0b5c8a; --good: #177245; --bad: #a3322c;
  }
  @media (prefers-color-scheme: dark) {
    :root { --bg: #12161b; --surface: #1b2129; --ink: #e8edf3; --muted: #9aa7b6; --line: #303a46; --accent: #6fb5dd; }
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--ink); font: 15px/1.5 system-ui, sans-serif; }
  header { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; padding: 18px 24px; border-bottom: 1px solid var(--line); background: var(--surface); }
  h1 { font-size: 18px; margin: 0; }
  main { padding: 24px; max-width: 1200px; margin: 0 auto; display: grid; gap: 18px; }
  .bar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
  button, input { font: inherit; }
  button { border: 1px solid var(--accent); background: var(--accent); color: #fff; border-radius: 8px; padding: 7px 14px; cursor: pointer; }
  button.secondary { background: transparent; color: var(--accent); }
  button:focus-visible, input:focus-visible, a:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
  input { border: 1px solid var(--line); border-radius: 8px; padding: 7px 10px; background: var(--surface); color: var(--ink); min-width: 240px; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 14px; }
  .card { background: var(--surface); border: 1px solid var(--line); border-radius: 12px; padding: 16px; }
  .card h2 { margin: 0 0 6px; font-size: 13px; color: var(--muted); font-weight: 600; text-transform: uppercase; letter-spacing: .04em; }
  .value { font-size: 28px; font-variant-numeric: tabular-nums; }
  section { background: var(--surface); border: 1px solid var(--line); border-radius: 12px; padding: 16px; overflow-x: auto; }
  section h2 { margin: 0 0 12px; font-size: 16px; }
  table { border-collapse: collapse; width: 100%; font-size: 14px; }
  th, td { text-align: left; padding: 7px 10px; border-bottom: 1px solid var(--line); white-space: nowrap; }
  th { color: var(--muted); font-weight: 600; }
  .state { font-weight: 600; }
  .state.done, .state.completed, .state.ready { color: var(--good); }
  .state.failed { color: var(--bad); }
  .notice { color: var(--muted); }
  .error { color: var(--bad); white-space: pre-wrap; }
  .dot { width: 9px; height: 9px; border-radius: 50%; background: var(--good); display: inline-block; margin-right: 7px; }
  .skip { position: absolute; left: -999px; }
  .skip:focus { left: 12px; top: 12px; background: var(--surface); padding: 8px; z-index: 2; }
  @media (max-width: 700px) { main { padding: 14px; } input { min-width: 0; width: 100%; } header { padding: 14px; } }
  @media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
</style>
</head>
<body>
<a class="skip" href="#work">Skip to the queue</a>
<header>
  <h1><span class="dot" aria-hidden="true"></span>Strata operations</h1>
  <div class="bar">
    <label for="token">Bearer token</label>
    <input id="token" type="password" autocomplete="off" placeholder="paste the token from /auth/login">
    <button id="save" type="button">Use token</button>
    <button id="refresh" type="button" class="secondary">Refresh</button>
  </div>
</header>
<main>
  <p id="error" class="error" role="alert"></p>
  <div class="cards">
    <div class="card"><h2>Queue depth</h2><div class="value" id="depth">-</div></div>
    <div class="card"><h2>Last job wait</h2><div class="value" id="wait">-</div></div>
    <div class="card"><h2>AI calls</h2><div class="value" id="calls">-</div></div>
    <div class="card"><h2>Reports ready</h2><div class="value" id="ready">-</div></div>
  </div>
  <section id="work">
    <h2>Recent work</h2>
    <p class="notice" id="jobs-notice">Enter a token to read the queue.</p>
    <table>
      <thead><tr><th>When</th><th>Kind</th><th>State</th><th>Attempts</th><th>Wait</th><th>Report</th></tr></thead>
      <tbody id="jobs"></tbody>
    </table>
  </section>
  <section>
    <h2>Recent reports</h2>
    <p class="notice" id="reports-notice">Enter a token to read the reports.</p>
    <table>
      <thead><tr><th>When</th><th>Kind</th><th>State</th><th>Bytes</th><th>Link</th></tr></thead>
      <tbody id="reports"></tbody>
    </table>
  </section>
  <section>
    <h2>Schedules</h2>
    <p class="notice" id="schedules-notice">Enter a token to read the schedules.</p>
    <table>
      <thead><tr><th>Name</th><th>Next fire</th><th>Delivery</th></tr></thead>
      <tbody id="schedules"></tbody>
    </table>
  </section>
</main>
<script>
  (function () {
    'use strict';
    var token = sessionStorage.getItem('strata-token') || '';
    var tokenInput = document.getElementById('token');
    var error = document.getElementById('error');

    function text(id, value) { document.getElementById(id).textContent = value; }
    function escapeHtml(value) {
      return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, function (character) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character];
      });
    }
    function metric(name) {
      var match = new RegExp('^' + name + ' ([0-9.]+)$', 'm').exec(metricsText);
      return match ? match[1] : null;
    }
    var metricsText = '';

    function get(path) {
      return fetch(path, { headers: token ? { authorization: 'Bearer ' + token } : {} }).then(function (response) {
        if (!response.ok) { throw new Error(path + ' answered ' + response.status); }
        return response.json();
      });
    }

    function notice(id, message) { document.getElementById(id).textContent = message; }

    function readQueue() {
      if (!token) {
        notice('jobs-notice', 'Enter a token to read the queue.');
        return Promise.resolve();
      }
      return get('/api/v1/jobs?page=1&pageSize=10').then(function (page) {
        notice('jobs-notice', page.items.length === 0 ? 'No work yet.' : '');
        document.getElementById('jobs').innerHTML = page.items.map(function (job) {
          return '<tr><td>' + escapeHtml(job.createdAt) + '</td><td>' + escapeHtml(job.kind) + '</td><td class="state ' +
            escapeHtml(job.status) + '">' + escapeHtml(job.status) + '</td><td>' + escapeHtml(job.attempts) + '</td><td>' +
            escapeHtml(job.waitMs === null ? '-' : job.waitMs + ' ms') + '</td><td>' + escapeHtml(job.reportId || '-') + '</td></tr>';
        }).join('');
      });
    }

    function readReports() {
      if (!token) {
        notice('reports-notice', 'Enter a token to read the reports.');
        return Promise.resolve();
      }
      return get('/api/v1/reports?page=1&pageSize=10').then(function (page) {
        notice('reports-notice', page.items.length === 0 ? 'No reports yet.' : '');
        var ready = page.items.filter(function (report) { return report.state === 'ready'; }).length;
        text('ready', ready);
        document.getElementById('reports').innerHTML = page.items.map(function (report) {
          var link = report.state === 'ready'
            ? '<a href="/api/v1/reports/' + encodeURIComponent(report.id) + '/file">download</a>'
            : '-';
          return '<tr><td>' + escapeHtml(report.createdAt) + '</td><td>' + escapeHtml(report.kind) + '</td><td class="state ' +
            escapeHtml(report.state) + '">' + escapeHtml(report.state) + '</td><td>' + escapeHtml(report.byteSize) + '</td><td>' + link + '</td></tr>';
        }).join('');
      });
    }

    function readSchedules() {
      if (!token) {
        notice('schedules-notice', 'Enter a token to read the schedules.');
        return Promise.resolve();
      }
      return get('/api/v1/job-schedules').then(function (answer) {
        var schedules = Array.isArray(answer) ? answer : (answer.items || []);
        notice('schedules-notice', schedules.length === 0 ? 'No schedules yet.' : '');
        document.getElementById('schedules').innerHTML = schedules.map(function (schedule) {
          return '<tr><td>' + escapeHtml(schedule.name) + '</td><td>' + escapeHtml(schedule.nextFireInWords) + '</td><td>' +
            escapeHtml(schedule.deliver) + '</td></tr>';
        }).join('');
      });
    }

    function readUsage() {
      if (!token) { text('calls', '-'); return Promise.resolve(); }
      return get('/api/v1/ai/usage').then(function (usage) { text('calls', usage.totals.attempts); });
    }

    function refresh() {
      error.textContent = '';
      return fetch('/api/v1/metrics').then(function (response) { return response.text(); }).then(function (body) {
        metricsText = body;
        text('depth', metric('strata_gauge_queue_depth') || '0');
        var wait = metric('strata_gauge_job_wait_milliseconds');
        text('wait', wait === null ? '-' : wait + ' ms');
      }).catch(function (failure) {
        error.textContent = failure.message;
      }).then(function () {
        return Promise.all([readQueue(), readReports(), readSchedules(), readUsage()]);
      }).catch(function (failure) {
        error.textContent = failure.message;
      });
    }

    document.getElementById('save').addEventListener('click', function () {
      token = tokenInput.value.trim();
      if (token) { sessionStorage.setItem('strata-token', token); } else { sessionStorage.removeItem('strata-token'); }
      refresh();
    });
    document.getElementById('refresh').addEventListener('click', refresh);
    tokenInput.value = token;
    refresh();
    setInterval(refresh, 5000);
  })();
</script>
</body>
</html>`;
