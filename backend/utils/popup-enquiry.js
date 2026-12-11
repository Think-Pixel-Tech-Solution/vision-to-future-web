'use strict';

const SERVICES = {
    'Planning & Design': ['2D Plan', '3D Elevation', 'Structural Drawing', 'Estimation', 'Other'],
    'Approval Works': ['Municipal Corporation Approvals', 'Town Panchayat Approvals', 'Rural Approvals', 'DTCP Layout & Plan Approvals', 'Other'],
    'Construction Works': ['Residential Building', 'Commercial Building', 'Renovation Works', 'Consulting', 'Other'],
    'Renovation Works': ['Residential Renovation', 'Commercial Renovation', 'Interior Renovation', 'Structural Renovation', 'Other'],
    Consulting: ['Construction Consultation', 'Architectural Consultation', 'Structural Consultation', 'Project Estimation', 'Other'],
    Other: ['General Requirement', 'Other']
};

function validatePopup(body) {
    const fields = ['name', 'city', 'email', 'phone', 'mainService', 'customMainService',
        'subService', 'customSubService', 'message', 'source', 'submissionId', 'submittedAt', 'website'];
    const data = {};
    for (const field of fields) {
        if (typeof body[field] !== 'string') return null;
        data[field] = body[field].trim();
        if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(data[field])) return null;
    }
    const meaningful = value => (value.match(/[\p{L}\p{N}]/gu) || []).length;
    if (data.name.length > 120 || meaningful(data.name) < 2 || !/\p{L}/u.test(data.name)
        || !/^[\p{L}\p{M} .'\u2019-]+$/u.test(data.name)
        || data.city.length > 120 || meaningful(data.city) < 2
        || data.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)
        || !/^\+?[\d\s()-]+$/.test(data.phone)) return null;
    let phone = data.phone.replace(/[\s()-]/g, '');
    if (phone.startsWith('+91')) phone = phone.slice(3);
    else if (phone.length === 12 && phone.startsWith('91')) phone = phone.slice(2);
    if (!/^[6-9]\d{9}$/.test(phone) || /^(\d)\1{9}$/.test(phone)) return null;
    data.phone = '+91' + phone;
    if (!Object.prototype.hasOwnProperty.call(SERVICES, data.mainService)
        || !SERVICES[data.mainService].includes(data.subService)
        || (data.mainService === 'Other' && meaningful(data.customMainService) < 3)
        || (data.subService === 'Other' && meaningful(data.customSubService) < 3)
        || data.customMainService.length > 200 || data.customSubService.length > 200
        || data.message.length > 2000 || data.website
        || !['Website Enquiry Popup', 'Get Quote Button'].includes(data.source)
        || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.submissionId)
        || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(data.submittedAt)) return null;
    const at = Date.parse(data.submittedAt);
    if (!Number.isFinite(at) || new Date(at).toISOString() !== data.submittedAt
        || at > Date.now() + 300000 || at < Date.now() - 86400000) return null;
    data.customMainService = data.mainService === 'Other' ? data.customMainService : '';
    data.customSubService = data.subService === 'Other' ? data.customSubService : '';
    data.kind = 'project-popup';
    return data;
}

module.exports = {SERVICES, validatePopup};
