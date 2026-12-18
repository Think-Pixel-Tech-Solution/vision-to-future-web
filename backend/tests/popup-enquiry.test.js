'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const {randomUUID} = require('node:crypto');
const {SERVICES, validatePopup} = require('../utils/popup-enquiry');
const frontend = require('../../frontend/assets/js/public/enquiry-popup');
function valid() {
    return {kind:'project-popup',name:'Arun Kumar',city:'Madurai',email:'arun@gmail.com',phone:'+91 9876543210',
        mainService:'Construction Works',customMainService:'',subService:'Residential Building',customSubService:'',
        message:'Two-floor house <script>alert(1)</script>',source:'Get Quote Button',website:'',
        submissionId:randomUUID(),submittedAt:new Date().toISOString()};
}
test('popup validates every service, custom requirement, email and Indian phone on both layers', () => {
    assert.deepEqual(frontend.services,SERVICES);
    for (const mainService of Object.keys(SERVICES)) for (const subService of SERVICES[mainService]) {
        const body = {...valid(),mainService,subService,customMainService:'Solar Installation',customSubService:'Rooftop Installation'};
        assert.ok(validatePopup(body),mainService+' '+subService);
        assert.deepEqual(frontend.errors(body),{});
    }
    for (const phone of ['9876543210','+91 9876543210','919876543210']) {
        assert.equal(validatePopup({...valid(),phone}).phone,'+919876543210');
        assert.equal(frontend.normalizePhone(phone),'+919876543210');
    }
    for (const [key,values] of Object.entries({
        name:['','   ','12','Arun123'],city:['','  ','!?'],
        email:['customer@','customer@gmail','customer.com','@gmail.com'],
        phone:['12345','abcdefghij','1111111111','9999999999','+91919876543210'],
        mainService:['fake',''],subService:['2D Plan',''],message:['x'.repeat(2001)]
    })) for (const value of values) {
        const body = {...valid(),[key]:value};
        assert.equal(validatePopup(body),null,key+': '+value.slice(0,30));
        assert.ok(frontend.errors(body)[key],key);
    }
    assert.equal(validatePopup({...valid(),mainService:'Other',customMainService:'  ',subService:'Other',customSubService:'  '}),null);
    assert.equal(validatePopup({...valid(),website:'bot'}),null);
    assert.equal(validatePopup({...valid(),source:'arbitrary'}),null);
    assert.equal(validatePopup({...valid(),submissionId:'123'}),null);
    assert.equal(validatePopup({...valid(),submittedAt:'2020-01-01T00:00:00.000Z'}),null);
    assert.ok(validatePopup({...valid(),message:'',name:"  O'Brien  "}));
});

test('existing enquiry API preserves contact flow and sends popup email only after provider acceptance', async t => {
    const calls = [];
    let providerFailure = false;
    require.cache[require.resolve('resend')] = {exports:{Resend:class {
        constructor() {this.emails={send:async (payload,options) => {
            calls.push({payload,options});
            await new Promise(resolve => setTimeout(resolve,40));
            return providerFailure ? {error:{name:'provider_failed',statusCode:500}} : {data:{id:'accepted'}};
        }};}
    }}};
    const handler = require('../routes/enquiries');
    process.env.ALLOWED_ORIGIN='https://vfassociates.com, https://www.vfassociates.com, http://localhost:5500';
    process.env.RESEND_API_KEY='isolated-test';
    process.env.RESEND_FROM_EMAIL='from@example.test';
    process.env.ENQUIRY_RECEIVER_EMAIL='company@example.test';
    const server=http.createServer((req,res)=>handler(req,res));
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    t.after(()=>server.close());
    const url='http://127.0.0.1:'+server.address().port;
    const post=(body, origin='http://localhost:5500')=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify(body)});
    const legacy={name:'Customer',city:'Madurai',email:'customer@gmail.com',phone:'1234567',service:'Planning',message:'Old form unchanged'};
    assert.equal((await post(legacy)).status,200);
    assert.equal(calls[0].payload.subject,'New website enquiry - Vision To Future');
    assert.ok(calls[0].payload.html.includes('website contact form'));
    assert.equal(calls[0].options,undefined);
    for (const origin of ['https://vfassociates.com','https://www.vfassociates.com']) {
        const result = await post(legacy, origin);
        assert.equal(result.status, 200);
        assert.equal(result.headers.get('access-control-allow-origin'), origin);
        assert.equal(calls.at(-1).payload.subject, 'New website enquiry - Vision To Future');
    }
    const noOrigin = await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(legacy)});
    assert.equal(noOrigin.status, 200);
    assert.equal(noOrigin.headers.get('access-control-allow-origin'), null);
    assert.equal(calls.at(-1).payload.subject, 'New website enquiry - Vision To Future');
    const deniedBefore = calls.length;
    assert.equal((await post(legacy, 'https://vfassociates.com.evil.example')).status, 403);
    assert.equal(calls.length, deniedBefore);
    const body=valid(),before=calls.length;
    const responses=await Promise.all([post(body),post(body)]);
    assert.deepEqual(responses.map(r=>r.status),[200,200]);
    assert.equal(calls.length,before+1,'concurrent duplicates share the provider request');
    assert.equal((await post(body)).status,200);
    assert.equal(calls.length,before+1,'successful replay is cached');
    const email=calls.at(-1);
    assert.equal(email.payload.subject,'New Website Enquiry \u2013 Vision To Future');
    assert.deepEqual(email.payload.to,['company@example.test']);
    assert.ok(email.payload.html.includes('New Project Enquiry Received'));
    assert.ok(email.payload.html.includes('Get Quote Button'));
    assert.ok(email.payload.html.includes('&lt;script&gt;'));
    assert.ok(!email.payload.html.includes('<script>'));
    assert.match(email.options.idempotencyKey,/^vtf-popup-[0-9a-f]{64}$/);
    providerFailure=true;
    const retry=valid();
    assert.equal((await post(retry)).status,502);
    const rejected=calls.at(-1);
    providerFailure=false;
    assert.equal((await post(retry)).status,200);
    assert.deepEqual(calls.at(-1),rejected,'uncertain retries use identical email payload and provider idempotency key');
    const invalidBefore=calls.length;
    assert.equal((await post({...valid(),phone:'abc'})).status,400);
    assert.equal((await post({...legacy,kind:'invalid'})).status,400);
    assert.equal(calls.length,invalidBefore);
    delete process.env.RESEND_API_KEY;
    assert.equal((await post(valid())).status,503);
    process.env.RESEND_API_KEY='isolated-test';
    let limited=false;
    for(let i=0;i<12;i++) {
        const result=await post(valid());
        if(result.status===429) {limited=true;assert.equal(result.headers.get('retry-after'),'600');break;}
        assert.equal(result.status,200);
    }
    assert.equal(limited,true,'basic popup spam limiting is enforced');
});
