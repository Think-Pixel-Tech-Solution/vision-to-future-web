'use strict';

const { Resend } = require('resend');

class EmailConfigurationError extends Error {
    constructor() {
        super('Email service configuration is incomplete.');
        this.name = 'EmailConfigurationError';
    }
}

class EmailDeliveryError extends Error {
    constructor(providerError) {
        super('Email provider rejected the message.');
        this.name = 'EmailDeliveryError';
        this.providerStatus = Number.isInteger(providerError && providerError.statusCode)
            ? providerError.statusCode
            : null;
        const code = providerError && (providerError.name || providerError.code);
        this.providerCode = typeof code === 'string' && /^[a-z0-9_-]{1,60}$/i.test(code)
            ? code
            : null;
    }
}

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (character) {
        return {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        }[character];
    });
}

function buildHtml(enquiry, submittedAt) {
    const rows = [
        ['Name', enquiry.name],
        ['Email', enquiry.email],
        ['Phone', enquiry.phone],
        ['City', enquiry.city],
        ['Service needed', enquiry.service],
        ['Submitted', submittedAt]
    ].map(function (entry) {
        return '<tr><th align="left" valign="top" style="padding:10px 12px;color:#526174;border-bottom:1px solid #e8edf2;">'
            + escapeHtml(entry[0])
            + '</th><td style="padding:10px 12px;color:#172334;border-bottom:1px solid #e8edf2;">'
            + escapeHtml(entry[1])
            + '</td></tr>';
    }).join('');

    return '<!doctype html><html><body style="margin:0;padding:24px;background:#f3f6fa;font-family:Arial,sans-serif;color:#172334;">'
        + '<div style="max-width:680px;margin:0 auto;background:#fff;border:1px solid #e5eaf0;border-radius:10px;overflow:hidden;">'
        + '<div style="padding:22px 26px;background:#142b45;color:#fff;"><h1 style="margin:0;font-size:21px;">New website enquiry</h1>'
        + '<p style="margin:7px 0 0;color:#d9e4f0;">Vision To Future</p></div>'
        + '<div style="padding:22px 26px;"><p style="margin:0 0 16px;">A customer submitted an enquiry through the website contact form.</p>'
        + '<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;">'
        + rows
        + '</table><h2 style="margin:22px 0 10px;font-size:16px;">Message</h2>'
        + '<div style="padding:14px;background:#f6f8fb;border-radius:6px;line-height:1.6;white-space:normal;">'
        + escapeHtml(enquiry.message).replace(/\r?\n/g, '<br>')
        + '</div></div></div></body></html>';
}

function buildText(enquiry, submittedAt) {
    return [
        'New website enquiry - Vision To Future',
        '',
        'Name: ' + enquiry.name,
        'Email: ' + enquiry.email,
        'Phone: ' + enquiry.phone,
        'City: ' + enquiry.city,
        'Service needed: ' + enquiry.service,
        'Submitted: ' + submittedAt,
        '',
        'Message:',
        enquiry.message
    ].join('\n');
}

function popupRows(enquiry, submittedAt) {
    return [
        ['Full Name', enquiry.name], ['Project Location', enquiry.city], ['Email Address', enquiry.email],
        ['Mobile Number', enquiry.phone], ['Main Service', enquiry.mainService],
        ...(enquiry.customMainService ? [['Specified Main Service', enquiry.customMainService]] : []),
        ['Sub-Service', enquiry.subService],
        ...(enquiry.customSubService ? [['Specified Sub-Service', enquiry.customSubService]] : []),
        ['Additional Project Details', enquiry.message || 'Not provided'],
        ['Submission Date and Time (IST)', submittedAt], ['Source', enquiry.source]
    ];
}

function buildPopupHtml(enquiry, submittedAt) {
    const rows = popupRows(enquiry, submittedAt).map(([label, value]) =>
        '<tr><th align="left" valign="top" style="padding:12px;border-bottom:1px solid #e4eaf2;width:38%;color:#526174;">' +
        escapeHtml(label) + '</th><td style="padding:12px;border-bottom:1px solid #e4eaf2;overflow-wrap:anywhere;">' +
        escapeHtml(value).replace(/\r?\n/g, '<br>') + '</td></tr>').join('');
    return '<!doctype html><html><body style="margin:0;padding:20px;background:#f3f6fa;font-family:Arial,sans-serif;color:#132f4d;">' +
        '<div style="max-width:680px;margin:auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e4eaf2;">' +
        '<div style="padding:28px;background:#132f4d;border-bottom:4px solid #e5a152;color:white;">' +
        '<p style="color:#f3c48f;margin:0 0 10px;">VISION TO FUTURE</p><h1 style="font-size:24px;margin:0;">New Project Enquiry Received</h1></div>' +
        '<div style="padding:20px;"><h2 style="font-size:18px;">Customer &amp; Project Information</h2>' +
        '<table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px;line-height:1.6;">' +
        rows + '</table></div></div></body></html>';
}

async function sendEnquiryEmail(enquiry, submittedAt, idempotencyKey) {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM_EMAIL;
    const to = process.env.ENQUIRY_RECEIVER_EMAIL;

    if (!apiKey || !from || !to) {
        throw new EmailConfigurationError();
    }

    const resend = new Resend(apiKey);
    let result;
    try {
        result = await resend.emails.send({
            from: from,
            to: [to],
            subject: enquiry.kind === 'project-popup' ? 'New Website Enquiry \u2013 Vision To Future' : 'New website enquiry - Vision To Future',
            html: enquiry.kind === 'project-popup' ? buildPopupHtml(enquiry, submittedAt) : buildHtml(enquiry, submittedAt),
            text: enquiry.kind === 'project-popup' ? ['New Project Enquiry Received', ...popupRows(enquiry, submittedAt).map(([label, value]) => label + ': ' + value)].join('\n') : buildText(enquiry, submittedAt)
        }, idempotencyKey ? {idempotencyKey} : undefined);
    } catch (error) {
        throw new EmailDeliveryError(error);
    }

    if (result.error || !result.data || !result.data.id) {
        throw new EmailDeliveryError(result.error);
    }

    return result.data.id;
}

function applicationRows(application, submittedAt) {
    const job = application.job || {};
    return [
        ['Job Title', job.title || 'General Application'],
        ['Department', job.department || 'Not provided'],
        ['Employment Type', job.employmentType || 'Full-time'],
        ['Application Date', submittedAt],
        ['Full Name', application.personal.name],
        ['Email Address', application.personal.email],
        ['Mobile Number', application.personal.mobile],
        ['City', application.personal.city],
        ['State', application.personal.state],
        ['Qualification', application.education.qualification],
        ['Institution Name', application.education.institutionName],
        ['Year of Passing', application.education.passingYear],
        ['Candidate Type', application.education.experienceLevel],
        ['Years of Experience', application.education.years],
        ['Previous Company', application.education.previousCompany || 'Not applicable'],
        ['Relevant Experience', application.education.workExperience || 'Not applicable']
    ];
}

function documentRows(documents) {
    const categories = [
        ['Resume', documents.resume],
        ['Educational Certificates', documents.certificates],
        ['Experience Certificates', documents.experienceCertificates],
        ['Portfolio / Supporting Documents', documents.portfolio]
    ];
    return categories.filter(function ([label, items]) {
        return label === 'Resume' || (items && items.length);
    }).map(function ([label, items]) {
        const names = (items || []).map(function (item) { return item.originalName || item.filename; }).filter(Boolean);
        return [label, names.length ? names.join(', ') : 'Not uploaded'];
    });
}

function buildApplicationHtml(application, submittedAt) {
    const rows = applicationRows(application, submittedAt).concat(documentRows(application.documents || {})).map(function ([label, value]) {
        return '<tr><th align="left" valign="top" style="padding:12px;border-bottom:1px solid #e4eaf2;width:38%;color:#526174;">'
            + escapeHtml(label) + '</th><td style="padding:12px;border-bottom:1px solid #e4eaf2;overflow-wrap:anywhere;">'
            + escapeHtml(value).replace(/\r?\n/g, '<br>') + '</td></tr>';
    }).join('');
    return '<!doctype html><html><body style="margin:0;padding:20px;background:#f3f6fa;font-family:Arial,sans-serif;color:#132f4d;">'
        + '<div style="max-width:680px;margin:auto;background:#fff;border:1px solid #e4eaf2;">'
        + '<div style="padding:28px;background:#132f4d;border-bottom:4px solid #d86600;color:#fff;"><p style="color:#f3c48f;margin:0 0 8px;">VISION TO FUTURE</p><h1 style="font-size:24px;margin:0;">New Job Application</h1></div>'
        + '<div style="padding:20px;"><table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px;line-height:1.6;">'
        + rows + '</table></div></div></body></html>';
}

async function sendJobApplicationEmail(application, submittedAt, attachments, idempotencyKey) {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM_EMAIL;
    const to = process.env.ENQUIRY_RECEIVER_EMAIL;
    if (!apiKey || !from || !to) throw new EmailConfigurationError();
    const resend = new Resend(apiKey);
    const jobTitle = application.job && application.job.title || 'General Application';
    const candidateName = application.personal.name;
    let result;
    try {
        result = await resend.emails.send({
            from,
            to: [to],
            subject: 'New Job Application - ' + jobTitle + ' - ' + candidateName,
            html: buildApplicationHtml(application, submittedAt),
            text: ['New Job Application - Vision To Future', '', ...applicationRows(application, submittedAt).map(function ([label, value]) { return label + ': ' + value; }), '', ...documentRows(application.documents || {}).map(function ([label, value]) { return label + ': ' + value; })].join('\n'),
            attachments: attachments.map(function (item) {
                return { filename: item.originalName, content: item.content, contentType: item.contentType };
            })
        }, idempotencyKey ? { idempotencyKey } : undefined);
    } catch (error) {
        throw new EmailDeliveryError(error);
    }
    if (result.error || !result.data || !result.data.id) throw new EmailDeliveryError(result.error);
    return result.data.id;
}

module.exports = {
    EmailConfigurationError,
    EmailDeliveryError,
    sendEnquiryEmail,
    sendJobApplicationEmail
};
