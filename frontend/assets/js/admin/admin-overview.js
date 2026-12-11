(function () {
    'use strict';

    function timestamp(value) {
        if (typeof value !== 'string' || !value.trim()) return null;
        var date = new Date(value);
        return Number.isFinite(date.getTime()) ? date : null;
    }

    function projectStatus(project) {
        if (project.lifecycleStatus === 'completed') return 'delivered';
        if (['planning', 'in_progress', 'on_hold'].includes(project.lifecycleStatus)) return 'ongoing';
        return ['delivered', 'ongoing'].includes(project.status) ? project.status : 'unknown';
    }

    function summarize(projects) {
        var counts = {total: projects.length, delivered: 0, ongoing: 0, unknown: 0};
        projects.forEach(function (project) { counts[projectStatus(project)] += 1; });
        return counts;
    }

    function monthKey(date) {
        return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
    }

    function growth(projects, months, now) {
        var series = [], indexed = {}, missingCreated = 0, datedCompletions = 0;
        for (var i = months - 1; i >= 0; i--) {
            var date = new Date(now.getFullYear(), now.getMonth() - i, 1);
            var item = {key: monthKey(date), date: date, created: 0, completed: 0};
            series.push(item);
            indexed[item.key] = item;
        }
        projects.forEach(function (project) {
            var created = timestamp(project.createdAt);
            if (!created) missingCreated += 1;
            if (created && created <= now && indexed[monthKey(created)]) indexed[monthKey(created)].created += 1;
            var completed = timestamp(project.completionDate);
            if (projectStatus(project) === 'delivered' && completed && completed <= now) {
                datedCompletions += 1;
                if (indexed[monthKey(completed)]) indexed[monthKey(completed)].completed += 1;
            }
        });
        return {series: series, missingCreated: missingCreated, hasCompletions: datedCompletions > 0};
    }

    function recentProjects(projects) {
        return projects.slice().sort(function (a, b) {
            return (timestamp(b.createdAt) || 0) - (timestamp(a.createdAt) || 0) ||
                String(a.id).localeCompare(String(b.id));
        }).slice(0, 5);
    }

    function recentUpdates(projects, blogs, members, now) {
        var events = [];
        function add(label, name, date, icon) {
            var at = timestamp(date);
            if (at && at <= now) events.push({label: label, name: name, at: at, icon: icon});
        }
        (projects || []).forEach(function (project) {
            add('Project added', project.name, project.createdAt, 'building-o');
            var created = timestamp(project.createdAt), updated = timestamp(project.updatedAt);
            if (updated && (!created || updated - created > 1000))
                add('Project updated', project.name, project.updatedAt, 'pencil');
        });
        (blogs || []).forEach(function (blog) {
            var created = timestamp(blog.created_at), published = timestamp(blog.published_at), updated = timestamp(blog.updated_at);
            if (blog.status === 'published') add('Blog published', blog.title, blog.published_at, 'file-text-o');
            var baseline = published && blog.status === 'published' ? published : created;
            if (updated && (!baseline || updated - baseline > 1000))
                add('Blog updated', blog.title, blog.updated_at, 'pencil');
        });
        (members || []).forEach(function (member) {
            // The existing team snapshot exposes updated_at, but not a creation timestamp.
            add('Team member updated', member.name, member.updated_at, 'user-o');
        });
        return events.sort(function (a, b) { return b.at - a.at; }).slice(0, 8);
    }

    if (typeof module !== 'undefined' && module.exports)
        module.exports = {timestamp: timestamp, projectStatus: projectStatus, summarize: summarize,
            growth: growth, recentProjects: recentProjects, recentUpdates: recentUpdates};
    if (typeof document === 'undefined') return;

    document.addEventListener('DOMContentLoaded', function initOverview() {
        var root = document.getElementById('admin-section-dashboard');
        if (!root || root.dataset.overviewReady) return;
        root.dataset.overviewReady = '1';
        var state = {projects: null, blogs: null, team: null, errors: {}, busy: false};
        var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
        var frames = new Map(), refreshTimer;
        function byId(id) { return root.querySelector('#' + id); }
        function escape(value) {
            return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
                return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char];
            });
        }
        function icon(name) { return '<i class="fa fa-' + name + '" aria-hidden="true"></i>'; }
        function dateLabel(value) {
            var date = timestamp(value);
            return date ? date.toLocaleDateString('en-IN', {day: 'numeric', month: 'short', year: 'numeric'}) : 'Date unavailable';
        }
        function empty(message, name) {
            return '<div class="ov-empty">' + icon(name || 'folder-open-o') + '<p>' + escape(message) + '</p></div>';
        }
        function setCount(id, count) {
            var element = byId(id);
            if (frames.has(id)) window.cancelAnimationFrame(frames.get(id));
            element.classList.remove('ov-skeleton');
            element.setAttribute('aria-label', count === null ? 'Unavailable' : String(count));
            var from = Number(element.dataset.value || 0);
            element.dataset.value = count === null ? '' : String(count);
            if (count === null || reducedMotion.matches || from === count || root.hidden) {
                element.textContent = count === null ? '--' : count.toLocaleString('en-IN');
                return;
            }
            var start;
            function tick(at) {
                if (!start) start = at;
                var elapsed = Math.min(1, (at - start) / 650);
                var value = Math.round(from + (count - from) * (1 - Math.pow(1 - elapsed, 3)));
                element.innerHTML = '<span aria-hidden="true">' + value.toLocaleString('en-IN') + '</span>';
                if (elapsed < 1) frames.set(id, window.requestAnimationFrame(tick));
                else frames.delete(id);
            }
            frames.set(id, window.requestAnimationFrame(tick));
        }
        function renderStats() {
            var counts = state.projects && summarize(state.projects);
            setCount('overviewTotal', counts ? counts.total : null);
            setCount('overviewDelivered', counts ? counts.delivered : null);
            setCount('overviewOngoing', counts ? counts.ongoing : null);
            setCount('overviewBlogs', state.blogs ? state.blogs.filter(function (blog) { return blog.status === 'published'; }).length : null);
            setCount('overviewTeam', state.team ? state.team.length : null);
        }
        function renderDonut() {
            var chart = byId('overviewStatusChart'), legend = byId('overviewStatusLegend');
            legend.innerHTML = '';
            if (!state.projects) { chart.innerHTML = empty('Project status is unavailable. Please retry.', 'exclamation-circle'); return; }
            var counts = summarize(state.projects);
            if (!counts.total) { chart.innerHTML = empty('Add your first project to see its status distribution.'); return; }
            var slices = [
                {label: 'Delivered Projects', count: counts.delivered, color: '#1e486e'},
                {label: 'Ongoing Projects', count: counts.ongoing, color: '#e5a152'}
            ];
            if (counts.unknown) slices.push({label: 'Unclassified', count: counts.unknown, color: '#97a5b5'});
            var offset = 0;
            chart.innerHTML = '<div class="ov-donut"><svg viewBox="0 0 160 160" role="img" aria-label="' +
                escape(slices.map(function (item) { return item.label + ': ' + item.count; }).join(', ')) + '">' +
                '<circle cx="80" cy="80" r="64" fill="none" stroke="var(--ov-border)" stroke-width="15"/>' +
                slices.map(function (item) {
                    var percent = item.count / counts.total * 100, previous = offset;
                    offset += percent;
                    return '<circle class="ov-donut-segment" cx="80" cy="80" r="64" pathLength="100" fill="none" stroke="' +
                        item.color + '" stroke-width="15" stroke-dasharray="' + percent + ' ' + (100 - percent) +
                        '" stroke-dashoffset="' + (-previous) + '" transform="rotate(-90 80 80)"><title>' +
                        escape(item.label) + ': ' + item.count + ' (' + Math.round(percent) + '%)</title></circle>';
                }).join('') + '</svg><div class="ov-donut-center" aria-hidden="true"><strong>' + counts.total + '</strong><span>Total projects</span></div></div>';
            legend.innerHTML = slices.map(function (item) {
                return '<div class="ov-legend-row"><span><span class="ov-dot" style="background:' + item.color + '"></span>' +
                    escape(item.label) + '</span><strong>' + item.count + '</strong><small>' +
                    Math.round(item.count / counts.total * 100) + '%</small></div>';
            }).join('');
        }
        function renderGrowth() {
            var chart = byId('overviewGrowthChart'), legend = byId('overviewGrowthLegend');
            var note = byId('overviewGrowthNote'), tooltip = byId('overviewChartTooltip');
            tooltip.textContent = '';
            legend.innerHTML = '';
            note.textContent = '';
            if (!state.projects) { chart.innerHTML = empty('Growth analytics are unavailable. Please retry.', 'exclamation-circle'); return; }
            var model = growth(state.projects, Number(byId('overviewRange').value), new Date());
            legend.innerHTML = '<span><span class="ov-dot ov-dot-created"></span>Projects created</span>' +
                (model.hasCompletions ? '<span><span class="ov-dot ov-dot-completed"></span>Projects completed</span>' : '');
            note.textContent = (model.hasCompletions ? 'Completions use recorded dates for delivered projects only.' :
                'Completion analytics appear when delivered projects have recorded completion dates.') +
                (model.missingCreated ? ' ' + model.missingCreated + ' project(s) have no creation date and are excluded from created counts.' : '');
            var max = Math.max.apply(null, model.series.map(function (item) { return Math.max(item.created, item.completed); }));
            if (!max) { chart.innerHTML = empty('No recorded project activity in this date range.', 'bar-chart'); return; }
            var ceiling = Math.max(2, Math.ceil(max / 2) * 2), plotWidth = 640, plotHeight = 170;
            var slot = plotWidth / model.series.length, width = Math.min(16, slot * .28), baseline = 200;
            var html = '<svg viewBox="0 0 710 244" role="group" aria-label="Monthly project growth. Focus a month for its counts.">';
            [0, ceiling / 2, ceiling].forEach(function (value) {
                var y = baseline - value / ceiling * plotHeight;
                html += '<line class="ov-grid-line" x1="42" x2="690" y1="' + y + '" y2="' + y + '"/>' +
                    '<text class="ov-axis-label" x="30" y="' + (y + 4) + '" text-anchor="end">' + value + '</text>';
            });
            model.series.forEach(function (item, index) {
                var x = 50 + slot * (index + .5);
                var label = item.date.toLocaleDateString('en-IN', {month: 'long', year: 'numeric'});
                var tip = label + ': ' + item.created + ' created' + (model.hasCompletions ? ', ' + item.completed + ' completed' : '');
                html += '<g class="ov-month" tabindex="0" role="img" aria-label="' + escape(tip) + '" data-chart-tip="' + escape(tip) + '">' +
                    '<title>' + escape(tip) + '</title><rect class="ov-chart-hit" x="' + (x - slot / 2) +
                    '" y="20" width="' + slot + '" height="210" rx="5"/>';
                [{value: item.created, className: 'ov-bar-created', x: x - (model.hasCompletions ? width + 2 : width / 2)},
                    {value: item.completed, className: 'ov-bar-completed', x: x + 2}].forEach(function (bar, barIndex) {
                    if (barIndex && !model.hasCompletions) return;
                    var height = bar.value / ceiling * plotHeight;
                    html += '<rect class="ov-bar ' + bar.className + '" x="' + bar.x + '" y="' + (baseline - height) +
                        '" width="' + width + '" height="' + height + '" rx="3"/>';
                });
                if (model.series.length <= 12 || index % 3 === 0)
                    html += '<text class="ov-axis-label" x="' + x + '" y="224" text-anchor="middle">' +
                        escape(item.date.toLocaleDateString('en-IN', {month: 'short', year: '2-digit'})) + '</text>';
                html += '</g>';
            });
            chart.innerHTML = html + '</svg>';
            tooltip.textContent = 'Hover over or focus a month to explore the numbers.';
        }
        function renderProjects() {
            var target = byId('overviewRecentProjects');
            if (!state.projects) { target.innerHTML = empty('Recent projects could not be loaded. Please retry.', 'exclamation-circle'); return; }
            var projects = recentProjects(state.projects);
            if (!projects.length) { target.innerHTML = empty('No projects yet. Start building your portfolio with Add New Project.'); return; }
            target.innerHTML = '<div class="ov-project-scroll"><table class="ov-project-table"><caption class="ov-sr-only">The five most recently created projects</caption>' +
                '<thead><tr><th scope="col">Project</th><th scope="col">Location</th><th scope="col">Status</th><th scope="col">Created</th></tr></thead><tbody>' +
                projects.map(function (project) {
                    var status = projectStatus(project), label = status === 'delivered' ? 'Delivered' : status === 'ongoing' ? 'Ongoing' : 'Unclassified';
                    var image = '';
                    try {
                        var url = new URL(project.image, location.href);
                        if (project.image && ['http:', 'https:'].includes(url.protocol)) image = url.href;
                    } catch (error) { console.warn('[overview] Invalid project thumbnail URL.'); }
                    return '<tr><td><div class="ov-project-name"><span class="ov-thumbnail">' +
                        icon('building-o') + (image ? '<img src="' + escape(image) + '" alt="" loading="lazy" width="48" height="48">' : '') +
                        '</span><span><strong>' + escape(project.name) + '</strong><small>' + escape(project.category || project.type || 'Uncategorized') +
                        '</small></span></div></td><td>' + escape(project.location || 'Not specified') + '</td><td><span class="ov-status ov-status-' +
                        status + '">' + label + '</span></td><td>' + escape(dateLabel(project.createdAt)) + '</td></tr>';
                }).join('') + '</tbody></table></div>';
        }
        function renderUpdates() {
            var events = recentUpdates(state.projects, state.blogs, state.team, new Date());
            byId('overviewUpdatesNote').textContent = 'Based on saved record timestamps, not a complete audit log. Team creation dates are not available.' +
                (Object.keys(state.errors).length ? ' Some sources are unavailable.' : '');
            byId('overviewUpdates').innerHTML = events.length ? '<ol class="ov-timeline">' + events.map(function (event) {
                return '<li><span class="ov-event-icon">' + icon(event.icon) + '</span><div><strong>' + escape(event.label) +
                    '</strong><p>' + escape(event.name) + '</p><time datetime="' + event.at.toISOString() + '">' +
                    escape(dateLabel(event.at.toISOString())) + '</time></div></li>';
            }).join('') + '</ol>' : empty(Object.keys(state.errors).length ? 'Content updates could not be fully loaded. Please retry.' :
                'No dated content updates are available yet.', 'clock-o');
        }
        function render() {
            renderStats();
            renderDonut();
            renderGrowth();
            renderProjects();
            renderUpdates();
        }
        async function loadBlogs() {
            var base = window.VTF_API_BASE_URL || ((location.hostname === 'localhost' || location.hostname === '127.0.0.1') ?
                location.protocol + '//' + location.hostname + ':3000' : location.origin);
            var response = await fetch(base.replace(/\/$/, '') + '/api/blogs?admin=1', {credentials: 'include', cache: 'no-store'});
            var data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Blog data could not be loaded.');
            if (!Array.isArray(data.posts)) throw new Error('Invalid blog response.');
            return data.posts;
        }
        async function refresh() {
            if (state.busy) return;
            state.busy = true;
            state.errors = {};
            byId('overviewRefresh').disabled = true;
            root.setAttribute('aria-busy', 'true');
            byId('overviewLoadStatus').textContent = 'Refreshing overview...';
            await Promise.all([
                {key: 'projects', label: 'Projects', get: function () { return window.VTFProjectsAPI.adminList().then(function (snapshot) { return snapshot.projects; }); }},
                {key: 'blogs', label: 'Blogs', get: loadBlogs},
                {key: 'team', label: 'Team', get: function () { return window.VTFTeamAPI.adminList().then(function (snapshot) { return snapshot.members; }); }}
            ].map(async function (source) {
                try {
                    var data = await source.get();
                    if (!Array.isArray(data)) throw new Error('Invalid ' + source.label.toLowerCase() + ' response.');
                    state[source.key] = data;
                } catch (error) {
                    state[source.key] = null;
                    state.errors[source.key] = source.label + ': ' + error.message;
                }
            }));
            state.busy = false;
            root.setAttribute('aria-busy', 'false');
            byId('overviewRefresh').disabled = false;
            var errors = Object.keys(state.errors).map(function (key) { return state.errors[key]; });
            byId('overviewLoadStatus').textContent = errors.length ? errors.join(' ') + ' Select Refresh to retry.' :
                'Overview updated from saved website data.';
            byId('overviewLoadStatus').classList.toggle('is-error', errors.length > 0);
            render();
        }

        var now = new Date();
        byId('overviewDate').dateTime = now.toISOString();
        byId('overviewDate').textContent = now.toLocaleDateString('en-IN', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'});
        byId('overviewRefresh').addEventListener('click', refresh);
        byId('overviewRange').addEventListener('change', renderGrowth);
        function showTooltip(event) {
            var month = event.target.closest('[data-chart-tip]');
            if (month) byId('overviewChartTooltip').textContent = month.getAttribute('data-chart-tip');
        }
        byId('overviewGrowthChart').addEventListener('pointerover', showTooltip);
        byId('overviewGrowthChart').addEventListener('click', showTooltip);
        byId('overviewGrowthChart').addEventListener('focusin', showTooltip);
        byId('overviewRecentProjects').addEventListener('error', function (event) {
            if (event.target.tagName === 'IMG') {
                event.target.remove();
                console.warn('[overview] A project thumbnail could not be loaded.');
            }
        }, true);
        root.addEventListener('click', function (event) {
            var action = event.target.closest('[data-overview-target]');
            if (!action) return;
            var target = action.getAttribute('data-overview-target');
            var section = document.getElementById('admin-section-' + target);
            if (section && !section.hidden) {
                var input = document.getElementById(action.getAttribute('data-overview-focus'));
                if (input) { input.scrollIntoView({block: 'center', behavior: reducedMotion.matches ? 'instant' : 'smooth'}); input.focus({preventScroll: true}); }
            }
        });
        document.addEventListener('vtf-admin-data-updated', function () {
            if (state.busy) return;
            window.clearTimeout(refreshTimer);
            refreshTimer = window.setTimeout(refresh, 300);
        });
        refresh();
    });
})();
