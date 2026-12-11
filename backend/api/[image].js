'use strict';

const handlers = {
    'team-image': require('../handlers/team-image'),
    'project-image': require('../handlers/project-image')
};

module.exports = function image(req, res) {
    const image = req.query && req.query.image
        || new URL(req.url, 'http://localhost').pathname.split('/').pop();
    if (!Object.prototype.hasOwnProperty.call(handlers, image)) {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify({ error: 'Not found.' }));
    }
    return handlers[image](req, res);
};
