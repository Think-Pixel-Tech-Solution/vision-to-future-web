(function (window) {
    'use strict';
    var jobsKey = 'vtf_career_jobs_v1';
    var updatesKey = 'vtf_career_sample_experience_v3';
    window.VTFCareerData = {
        jobs: [
            {
                id: 'job-civil-engineer', slug: 'civil-engineer', title: 'Civil Engineer',
                department: 'Civil Engineering', employmentType: 'Full-time', experienceLevel: 'Experienced',
                minExperience: 2, maxExperience: 2, location: 'Madurai, Tamil Nadu',
                description: 'Support the delivery of residential and commercial construction projects from site planning through execution.',
                postedDate: '2026-11-18', qualification: 'B.E. / B.Tech in Civil Engineering',
                responsibilities: ['Coordinate daily construction activities and site inspections.', 'Review drawings, measurements and quality documentation.', 'Work with project teams to monitor schedules and resolve site issues.'],
                skills: ['AutoCAD', 'Site coordination', 'Quality control', 'Construction documentation'],
                jobId: 'VTF-CE-2026-01',
                candidateProfile: ['Strong communication and reporting skills.', 'Problem-solving mindset for site coordination.', 'Professional and collaborative working attitude.'],
                benefits: ['Professional development', 'Career growth opportunities', 'Practical project exposure', 'Supportive working environment'],
                reportingTo: 'Project Manager', workMode: 'On-site', workingDays: 'Monday to Saturday', workingSchedule: '9:00 AM to 6:00 PM',
                salary: 'Based on experience', deadline: '2027-02-28', vacancies: 2, status: 'Published', demo: true
            },
            {
                id: 'job-junior-civil-engineer', slug: 'junior-civil-engineer', title: 'Junior Civil Engineer',
                department: 'Civil Engineering', employmentType: 'Full-time', experienceLevel: 'Fresher',
                minExperience: 0, maxExperience: 2, location: 'Madurai, Tamil Nadu',
                description: 'Assist engineers with site measurements, progress reporting and construction quality checks.',
                postedDate: '2026-11-12', qualification: 'B.E. / B.Tech in Civil Engineering',
                responsibilities: ['Assist with site inspections and quantity measurements.', 'Maintain daily progress and material records.', 'Coordinate with supervisors and design teams.'],
                skills: ['AutoCAD basics', 'Communication', 'Site documentation', 'Microsoft Office'],
                jobId: 'VTF-JCE-2026-02',
                candidateProfile: ['Willingness to learn from field teams.', 'Clear communication and teamwork.', 'Professional attitude and responsibility.'],
                benefits: ['Technical learning opportunities', 'Practical project exposure', 'Supportive working environment'],
                reportingTo: 'Senior Site Engineer', workMode: 'On-site', workingDays: 'Monday to Saturday', workingSchedule: '9:00 AM to 6:00 PM',
                salary: '', deadline: '2027-02-28', vacancies: 2, status: 'Published', demo: true
            },
            {
                id: 'job-site-engineer', slug: 'site-engineer', title: 'Site Engineer',
                department: 'Construction', employmentType: 'Full-time', experienceLevel: 'Experienced',
                minExperience: 2, maxExperience: 2, location: 'Madurai, Tamil Nadu',
                description: 'Coordinate on-site execution and ensure work progresses to approved drawings and quality standards.',
                postedDate: '2026-11-05', qualification: 'Diploma or Degree in Civil Engineering',
                responsibilities: ['Coordinate contractors and work plans on site.', 'Track project progress and material usage.', 'Escalate safety, quality or schedule concerns.'],
                skills: ['Construction supervision', 'Reading drawings', 'Site safety', 'Reporting'],
                jobId: 'VTF-SE-2026-03',
                candidateProfile: ['Ability to manage responsibilities in fast-paced site operations.', 'Good coordination with vendors and teams.', 'Strong practical technical knowledge.'],
                benefits: ['Career growth opportunities', 'Practical project exposure', 'Supportive working environment'],
                reportingTo: 'Construction Manager', workMode: 'On-site', workingDays: 'Monday to Saturday', workingSchedule: '8:30 AM to 6:00 PM',
                salary: '', deadline: '2027-02-28', vacancies: 1, status: 'Published', demo: true
            },
            {
                id: 'job-autocad-designer', slug: 'autocad-designer', title: 'AutoCAD Designer',
                department: 'Planning & Design', employmentType: 'Full-time', experienceLevel: 'Experienced',
                minExperience: 2, maxExperience: 2, location: 'Madurai, Tamil Nadu',
                description: 'Prepare and revise clear architectural and construction drawings in collaboration with the design team.',
                postedDate: '2026-10-28', qualification: 'Diploma / Degree in Architecture or Civil Engineering',
                responsibilities: ['Prepare accurate 2D plans and construction drawings.', 'Update drawings based on project feedback.', 'Coordinate drawing revisions with engineers and clients.'],
                skills: ['AutoCAD', 'Technical drafting', 'Drawing coordination', 'Attention to detail'],
                jobId: 'VTF-AD-2026-04',
                candidateProfile: ['Attention to detail in drawing outputs.', 'Collaborative communication with engineering teams.', 'Professional approach to revisions and deadlines.'],
                benefits: ['Professional development', 'Technical learning opportunities', 'Career growth opportunities'],
                reportingTo: 'Design Lead', workMode: 'On-site', workingDays: 'Monday to Saturday', workingSchedule: '9:30 AM to 6:30 PM',
                salary: '', deadline: '2027-02-28', vacancies: 1, status: 'Published', demo: true
            },
            {
                id: 'job-quantity-surveyor', slug: 'quantity-surveyor', title: 'Quantity Surveyor',
                department: 'Estimation & Billing', employmentType: 'Full-time', experienceLevel: 'Experienced',
                minExperience: 2, maxExperience: 2, location: 'Madurai, Tamil Nadu',
                description: 'Prepare project quantity take-offs, cost estimates and billing documentation for building projects.',
                postedDate: '2026-10-22', qualification: 'B.E. / B.Tech or Diploma in Civil Engineering',
                responsibilities: ['Prepare quantity take-offs from drawings.', 'Support cost estimates and project billing.', 'Track variations and maintain measurement records.'],
                skills: ['Quantity estimation', 'Excel', 'BOQ preparation', 'Construction drawings'],
                jobId: 'VTF-QS-2026-05',
                candidateProfile: ['Analytical thinking and cost awareness.', 'Strong documentation and reporting capability.', 'Collaborative approach with planning and site teams.'],
                benefits: ['Professional development', 'Career growth opportunities', 'Supportive working environment'],
                reportingTo: 'Planning Manager', workMode: 'On-site', workingDays: 'Monday to Saturday', workingSchedule: '9:00 AM to 6:00 PM',
                salary: '', deadline: '2027-02-28', vacancies: 1, status: 'Published', demo: true
            },
            {
                id: 'job-project-coordinator', slug: 'project-coordinator', title: 'Project Coordinator',
                department: 'Construction', employmentType: 'Full-time', experienceLevel: 'Experienced',
                minExperience: 2, maxExperience: 2, location: 'Madurai, Tamil Nadu',
                description: 'Support communication, documentation and scheduling across project teams and stakeholders.',
                postedDate: '2026-10-14', qualification: 'Bachelor’s degree in a relevant discipline',
                responsibilities: ['Maintain project schedules and meeting records.', 'Coordinate communication between internal teams.', 'Organize project documentation and status updates.'],
                skills: ['Project coordination', 'Written communication', 'Scheduling', 'Microsoft Office'],
                jobId: 'VTF-PC-2026-06',
                candidateProfile: ['Organized communication and follow-up skills.', 'Problem-solving and coordination ability.', 'Professional and accountable work style.'],
                benefits: ['Career growth opportunities', 'Supportive working environment', 'Professional development'],
                reportingTo: 'Operations Head', workMode: 'On-site', workingDays: 'Monday to Saturday', workingSchedule: '9:30 AM to 6:30 PM',
                salary: '', deadline: '2027-02-28', vacancies: 1, status: 'Published', demo: true
            }
        ],
        applications: [
            { id: 'VTF-DEMO-2401', name: 'Arun Kumar', email: 'arun.kumar@example.com', mobile: '+91 98765 43210', qualification: 'B.E. / B.Tech', specialization: 'Civil Engineering', experienceLevel: 'Experienced', years: 4, location: 'Madurai', position: 'Civil Engineer', salary: '', resumeName: 'arun_kumar_resume.pdf', resumeSize: 286720, coverLetter: 'Interested in contributing to residential and commercial project delivery.', consent: true, appliedAt: '2026-11-22T09:30:00.000Z', status: 'New', notes: '', demo: true },
            { id: 'VTF-DEMO-2402', name: 'Priya S.', email: 'priya.s@example.com', mobile: '+91 91234 56780', qualification: 'B.E. / B.Tech', specialization: 'Civil Engineering', experienceLevel: 'Fresher', years: 0, location: 'Madurai', position: 'Junior Civil Engineer', salary: '', resumeName: 'priya_s_resume.pdf', resumeSize: 194560, coverLetter: '', consent: true, appliedAt: '2026-11-21T11:15:00.000Z', status: 'Shortlisted', notes: 'Demo record for the careers dashboard.', demo: true },
            { id: 'VTF-DEMO-2403', name: 'Karthik R.', email: 'karthik.r@example.com', mobile: '+91 99876 54321', qualification: 'Diploma', specialization: 'Architecture & Design', experienceLevel: 'Experienced', years: 3, location: 'Madurai', position: 'AutoCAD Designer', salary: '', resumeName: 'karthik_r_resume.pdf', resumeSize: 327680, coverLetter: '', consent: true, appliedAt: '2026-11-20T08:45:00.000Z', status: 'Interview Scheduled', notes: '', demo: true }
        ]
    };

    window.VTFCareerData.loadJobs = function () {
        var stored;
        try {
            stored = window.localStorage.getItem(jobsKey);
        } catch (error) {
            console.error('[careers] Could not read saved job listings.', error);
            return window.VTFCareerData.jobs;
        }
        if (!stored) return window.VTFCareerData.jobs;
        var jobs;
        try {
            jobs = JSON.parse(stored);
        } catch (error) {
            console.error('[careers] Saved job listings are invalid.', error);
            return window.VTFCareerData.jobs;
        }
        if (!Array.isArray(jobs)) {
            console.error('[careers] Saved job listings must be an array.');
            return window.VTFCareerData.jobs;
        }
        try {
            if (window.localStorage.getItem(updatesKey)) return jobs;
            var changed = false;
            jobs = jobs.map(function (job) {
                if (!job || !job.demo || job.id !== 'job-junior-civil-engineer' ||
                    job.experienceLevel !== 'Experienced' || job.minExperience !== 2 || job.maxExperience !== 2) return job;
                changed = true;
                return Object.assign({}, job, { experienceLevel: 'Fresher', minExperience: 0, maxExperience: 2 });
            });
            if (changed) window.localStorage.setItem(jobsKey, JSON.stringify(jobs));
            window.localStorage.setItem(updatesKey, '1');
        } catch (error) {
            console.error('[careers] Could not update sample job experience.', error);
        }
        return jobs;
    };
})(window);
