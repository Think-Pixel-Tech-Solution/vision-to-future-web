'use strict';
const { handleImage } = require('../team-image');
module.exports = (req, res) => handleImage(req, res, 'projects');
