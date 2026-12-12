(function () {
    'use strict';

    var container = document.getElementById('team-profiles');
    if (!container) return;
    var requestId = 0;
    var cacheKey = 'vtf_public_team_v1';
    var cacheLifetime = 5 * 60 * 1000;
    var renderedData = null;
    var hasRendered = false;

    function showTeam(team) {
        var serialized = JSON.stringify(team);
        if (serialized !== renderedData) {
            renderTeam(team);
            renderedData = serialized;
            if (window.VTFMotion) window.VTFMotion.registerTeam();
        }
        hasRendered = true;
        if (window.VTFAboutLoader) window.VTFAboutLoader.teamReady();
    }

    function restoreTeam() {
        try {
            var cached = JSON.parse(sessionStorage.getItem(cacheKey));
            if (cached && Array.isArray(cached.team) && Number.isFinite(cached.savedAt) &&
                cached.savedAt <= Date.now() && Date.now() - cached.savedAt < cacheLifetime) {
                showTeam(cached.team);
            }
        } catch (error) {
            console.warn('[team] Unable to restore cached profiles:', error.message);
        }
    }

    function cacheTeam(team) {
        try {
            sessionStorage.setItem(cacheKey, JSON.stringify({ savedAt: Date.now(), team: team }));
        } catch (error) {
            console.warn('[team] Unable to cache profiles:', error.message);
        }
    }

    function renderTeam(data) {
    var team = data.map(function (member, index) {
        return {
            name: member.name, role: member.role, experience: member.experience || '',
            skills: member.skills || '', bio: member.bio || '',
            image: member.image || 'assets/images/team-placeholder.svg',
            director: Boolean(member.director),
            displayOrder: Number(member.display_order) > 0 ? Number(member.display_order) : Infinity,
            originalIndex: index
        };
    });
    container.textContent = '';
    var activeDirector = team.find(function (member) {
        return member.status !== 'inactive' && member.director && member.image;
    });
    var aboutLeadImage = document.getElementById('aboutLeadImage');
    if (aboutLeadImage) {
        var leadImage = activeDirector ? activeDirector.image : 'assets/images/about/about.jpg';
        if (aboutLeadImage.getAttribute('src') !== leadImage) aboutLeadImage.src = leadImage;
        aboutLeadImage.alt = activeDirector ? 'Managing Director ' + activeDirector.name :
            'Vision To Future construction team on site';
    }
    var oldDirectorDetails = document.getElementById('aboutDirectorDetails');
    if (oldDirectorDetails) oldDirectorDetails.hidden = true;
    if (aboutLeadImage && activeDirector) {
        var directorDetails = document.getElementById('aboutDirectorDetails');
        var directorName = document.getElementById('aboutDirectorName');
        var directorRole = document.getElementById('aboutDirectorRole');
        var directorBio = document.getElementById('aboutDirectorBio');
        var directorSkills = document.getElementById('aboutDirectorSkills');
        if (directorDetails && directorName && directorRole && directorBio && directorSkills) {
            directorName.textContent = activeDirector.name;
            directorRole.textContent = activeDirector.role;
            directorBio.textContent = activeDirector.bio;
            directorBio.hidden = !activeDirector.bio;
            directorSkills.textContent = activeDirector.skills;
            directorSkills.hidden = !activeDirector.skills;
            directorDetails.hidden = false;
        }
    }

    function textElement(tag, className, text) {
        var element = document.createElement(tag);
        element.className = className;
        element.textContent = text;
        return element;
    }

    var employees = document.createElement('div');
    employees.className = 'team-grid';

    team.filter(function (member) {
        return member.status !== 'inactive' && !member.director && member.name && member.role && member.image;
    }).sort(function (a, b) {
        return (a.displayOrder - b.displayOrder) || (a.originalIndex - b.originalIndex);
    }).forEach(function (member) {
        var card = document.createElement('article');
        card.className = 'team-card';

        var media = document.createElement('div');
        media.className = 'team-media';
        var image = document.createElement('img');
        image.src = member.image;
        image.alt = 'Profile image of ' + member.name;
        image.loading = 'lazy';
        media.appendChild(image);
        if (member.experience) {
            var badge = document.createElement('div');
            badge.className = 'exp-badge team-exp-badge';
            var experienceMatch = member.experience.match(/^(\d+(?:\.\d+)?\+?)\s*(?:(?:years?|yrs?)(?:\s+of\s+experience)?|experience)?$/i);
            if (experienceMatch) {
                badge.appendChild(textElement('span', 'exp-num', experienceMatch[1]));
                badge.appendChild(textElement('span', 'exp-txt', 'Years of Experience'));
            } else {
                badge.appendChild(textElement('span', 'exp-txt', member.experience));
            }
            media.appendChild(badge);
        }

        var content = document.createElement('div');
        content.className = 'team-content';
        content.appendChild(textElement('p', 'team-role', member.role));
        content.appendChild(textElement('h3', 'team-name', member.name));
        if (member.bio) content.appendChild(textElement('p', 'team-bio', member.bio));
        if (member.skills) content.appendChild(textElement('p', 'team-skills', member.skills));
        card.appendChild(media);
        card.appendChild(content);
        employees.appendChild(card);
    });

    if (!activeDirector && !employees.children.length) {
        container.innerHTML = '<p class="team-placeholder-note">No team members added yet. Please add team profiles from Admin Dashboard.</p>';
        return;
    }

    if (employees.children.length) container.appendChild(employees);
    }

    function loadTeam() {
        var current = ++requestId;
        window.VTFTeamAPI.list().then(function (team) {
            if (current !== requestId) return;
            showTeam(team);
            cacheTeam(team);
        }).catch(function (error) {
            if (current !== requestId) return;
            console.error('[team] Unable to load team:', error.message);
            if (!hasRendered) container.textContent = 'Team profiles are temporarily unavailable.';
            if (window.VTFAboutLoader) window.VTFAboutLoader.teamReady();
        });
    }
    container.textContent = 'Loading team profiles...';
    restoreTeam();
    loadTeam();
    document.addEventListener('visibilitychange', function () {
        if (!document.hidden) loadTeam();
    });
})();
