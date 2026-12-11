'use strict';

const { handle } = require('../../services/pricing/handler');
module.exports = (req, res) => handle(req, res, null);
