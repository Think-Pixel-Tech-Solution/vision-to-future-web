(function () {
    'use strict';

    var container = document.getElementById('team-profiles');
    if (!container) return;
    var requestId = 0;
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
        aboutLeadImage.src = 'assets/images/about/about.jpg';
        aboutLeadImage.alt = 'Vision To Future construction team on site';
    }
    var oldDirectorDetails = document.getElementById('aboutDirectorDetails');
    if (oldDirectorDetails) oldDirectorDetails.hidden = true;
    if (aboutLeadImage && activeDirector) {
        aboutLeadImage.src = activeDirector.image;
        aboutLeadImage.alt = 'Managing Director ' + activeDirector.name;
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
            if (current === requestId) renderTeam(team);
        }).catch(function (error) {
            if (current !== requestId) return;
            console.error('[team] Unable to load team:', error.message);
            container.textContent = 'Team profiles are temporarily unavailable.';
        });
    }
    container.textContent = 'Loading team profiles...';
    loadTeam();
    document.addEventListener('visibilitychange', function () {
        if (!document.hidden) loadTeam();
    });
})();
