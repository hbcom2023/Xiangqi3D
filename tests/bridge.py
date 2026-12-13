import json
import os
import tempfile
import sys
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import build_opener, Request, ProxyHandler

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import game

class BridgeTest(unittest.TestCase):
    def setUp(self):
        self.srv=game.create()
        self.url='http://'+self.srv.authority
        self.thread=threading.Thread(target=self.srv.serve_forever,kwargs={'poll_interval':0.02},daemon=True)
        self.thread.start()
        self.data={'provider':'kimi','model':'kimi-k3.1-pro','legal':['b2e2','h2e2'],'side':1,'fen':'example w'}

    def tearDown(self):
        self.srv.shutdown()
        self.srv.server_close()

    def req(self,path,data=None,origin=None,token=None):
        req=Request(self.url+path,data=None if data is None else json.dumps(data).encode(),
                    headers={'Origin':origin or self.url,'Content-Type':'application/json','X-Game':token or self.srv.secret})
        with build_opener(ProxyHandler({})).open(req,timeout=3) as resp:
            return resp.read().decode()

    def test_separate_windows(self):
        with self.assertRaises(OSError):
            game.create(self.srv.server_port).server_close()
        self.req('/api/key',{'provider':'deepseek','key':'sk-temp-one-window'})
        with game.create() as other:
            self.assertNotEqual(other.server_port,self.srv.server_port)
            self.assertNotEqual(other.secret,self.srv.secret)
            self.assertEqual(other.keys.summary()['ready'],[])
            self.assertIn('deepseek',self.srv.keys.summary()['ready'])

    def test_local_access(self):
        for path in ['/game.py','/../game.py','/tests/bridge.py','/web/../game.py']:
            with self.assertRaises(HTTPError) as error:self.req(path)
            self.assertEqual(error.exception.code,404)
        self.assertIn('弈境',self.req('/'))
        for args in [{'origin':'https://example.com'},{'token':'wrong'}]:
            with self.assertRaises(HTTPError) as error:self.req('/api/ping',{},**args)
            self.assertEqual(error.exception.code,403)

    @patch('game.upstream',side_effect=AssertionError("must reject locally"))
    def test_credentials(self,mock):
        first = 'sk-test-primary-1111'
        note = json.loads(self.req('/api/key',{'provider':'deepseek','key':'\ufeff"Bearer '+first+'"\u200b'}))
        self.assertTrue(note['cleaned'])
        self.assertEqual(note['state']['length'],len(first))
        self.assertEqual(self.srv.keys.current('deepseek')[0],first)
        for bad in ['sk-***-test','sk-test...test','https://api.deepseek.com','Bearer ','MOONSHOT_API_KEY=sk-test-wrong-platform','sk-test invalid']:
            with self.assertRaises(HTTPError):
                self.req('/api/key',{'provider':'deepseek','key':bad})
            self.assertEqual(self.srv.keys.current('deepseek')[0],first)
        self.assertNotIn(first,self.req('/api/ping',{}))
        self.assertEqual(game.normalize_key('kimi',"export MOONSHOT_API_KEY='sk-test-23456'"),'sk-test-23456')
        self.req('/api/key',{'provider':'deepseek','key':'sk-another-value-1111'})
        with self.assertRaises(HTTPError):
            self.req('/api/models',{'provider':'deepseek','revision':note['state']['revision']})
        self.req('/api/key',{'provider':'deepseek','key':''})
        self.assertNotIn('deepseek',json.loads(self.req('/api/ping',{}))['ready'])

    def test_platform_identifiers(self):
        for provider,identifier,label in [('deepseek','12345678-1234-1234-1234-123456789012','UUID'),
                                          ('kimi','ak-'+'1'*20,'编号'),('kimi','key-'+'a'*19,'编号')]:
            with self.assertRaises(HTTPError) as caught:
                self.req('/api/key',{'provider':provider,'key':identifier})
            self.assertIn(label,caught.exception.read().decode())
            with patch('game.vault.load',side_effect=lambda _,p:identifier if p==provider else ''):
                summary=game.Keys(Path('.'),use_env=False).summary()
            self.assertNotIn(provider,summary['ready'])
            self.assertIn(label,summary['keys'][provider]['problem'])
            self.assertNotIn(identifier,json.dumps(summary))
            self.assertEqual(game.normalize_key(provider,'sk-'+'1'*33),'sk-'+'1'*33)

    @unittest.skipUnless(os.name=='nt','Windows DPAPI')
    def test_remember(self):
        with tempfile.TemporaryDirectory(dir=Path(__file__).parent) as folder:
            root=Path(folder)
            fake='sk-dummy-key-to-test-encryption'
            first=game.Keys(root,use_env=False)
            first.change('kimi',{'key':fake})
            self.assertFalse(list(root.iterdir()))
            first.change('kimi',{'remember':True})
            self.assertNotIn(fake.encode(),(root/'kimi.dpapi').read_bytes())
            second=game.Keys(root,use_env=False)
            self.assertEqual(second.current('kimi')[0],fake)
            self.assertEqual(second.summary()['keys']['kimi']['source'],'saved')
            self.assertNotIn(fake,json.dumps(second.summary()))
            second.change('kimi',{'remember':False})
            self.assertEqual(second.current('kimi')[0],fake)
            self.assertEqual(game.Keys(root,use_env=False).summary()['ready'],[])

    @patch('game.upstream')
    def test_providers(self,mock):
        for provider,model in [('deepseek','deepseek-flash'),('kimi','kimi-k3.1-pro'),('kimi-intl','kimi-k2.6'),('openai','gpt-6.3-astra')]:
            self.req('/api/key',{'provider':provider,'key':'test-only-'+provider})
            self.assertNotIn('test-only-',self.req('/api/ping',{}))
            mock.return_value={'data':[{'id':model}]}
            self.assertIn(model,self.req('/api/models',{'provider':provider}))
            if provider=='openai':
                mock.return_value={'output':[{'type':'reasoning'},{'type':'message','content':[{'type':'output_text','text':'B2E2'}]}],'usage':{'total_tokens':27}}
            else:
                mock.return_value={'choices':[{'message':{'content':'b2e2','reasoning_content':'h2e2'}}],'usage':{'total_tokens':27}}
            result=self.req('/api/move',dict(self.data,provider=provider,model=model))
            self.assertEqual(json.loads(result),{'move':'b2e2','tokens':27})
            who,key,path,payload=mock.call_args.args
            self.assertEqual(who,provider)
            self.assertEqual(key,'test-only-'+provider)
            self.assertEqual(path,'/responses' if provider=='openai' else '/chat/completions')
            if model.startswith('kimi-k3'):
                self.assertEqual(payload['reasoning_effort'],'low')
                self.assertNotIn('thinking',payload)
            if provider=='deepseek':self.assertEqual(payload['thinking']['type'],'disabled')
            if provider=='openai':self.assertFalse(payload['store'])

    @patch('game.upstream')
    def test_errors(self,mock):
        self.req('/api/key',{'provider':'kimi','key':'placeholder'})
        for answer in ['a0a9','h2e2 or b2e2','',None]:
            mock.return_value={'choices':[{'message':{'content':answer}}]}
            with self.assertRaises(HTTPError) as error:self.req('/api/move',self.data)
            self.assertIn('合法走法',error.exception.read().decode())
        mock.side_effect=game.UserError('模型响应超时')
        with self.assertRaises(HTTPError) as error:self.req('/api/move',self.data)
        self.assertIn('超时',error.exception.read().decode())
        self.assertFalse(self.srv.slot.locked())

    @patch('game.choose')
    def test_sponsor(self,choose):
        self.req('/api/key',{'provider':'deepseek','key':'sk-test-grant-one'})
        rev=self.srv.keys.current('deepseek')[1]
        grant=dict(choices=[dict(provider='deepseek',model='deepseek-test-pro',revision=rev)],cap=2,minutes=10)
        sponsor=self.srv.sponsor
        def create():
            return json.loads(self.req('/api/grant',grant))['ticket']
        req=dict(index=0,fen='rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w',
                 side=1,recent=[],legal=['b2e2'],ticket=create(),provider='kimi',model='ignored')
        def run(**kw):
            return sponsor.request({**req,**kw},self.srv.keys)
        for bad in (dict(index=1),dict(index=-1),dict(index=False),dict(ticket='unknown'),dict(fen='messaging'),
                    dict(recent=['hello']),dict(legal=['bad'])):
            with self.assertRaises(game.UserError):
                run(**bad)
        choose.assert_not_called()
        choose.return_value={'move':'b2e2','tokens':200}
        self.assertEqual(json.loads(self.req('/api/sponsored',req)),dict(left=1,move='b2e2'))
        who,_,payload=choose.call_args.args
        self.assertEqual((who,payload['model']),('deepseek','deepseek-test-pro'))
        choose.side_effect=game.UserError('mock upstream failed')
        self.assertEqual(run()['left'],0)
        with self.assertRaises(game.UserError):
            run()
        req['ticket']=create()
        self.req('/api/revoke',dict(ticket=req['ticket']))
        with self.assertRaises(game.UserError):
            run()
        req['ticket']=create()
        sponsor.until=0
        with self.assertRaises(game.UserError):
            run()
        req['ticket']=create()
        self.req('/api/key',{'provider':'deepseek','key':'sk-test-replacement'})
        with self.assertRaises(game.UserError):
            run()
        self.assertEqual(choose.call_count,2)

    @patch('game.choose',return_value={'move':'b2e2'})
    def test_concurrent_grant(self,choose):
        from concurrent.futures import ThreadPoolExecutor
        self.srv.keys.change('kimi',{'key':'sk-test-grant-concurrency'})
        sponsor=self.srv.sponsor
        grant=dict(choices=[dict(provider='kimi',model='kimi-k3',revision=self.srv.keys.current('kimi')[1])],cap=3,minutes=10)
        ticket=sponsor.grant(grant,self.srv.keys)['ticket']
        def turn(_):
            try:
                return sponsor.request(dict(ticket=ticket,index=0,side=1,fen='9/9/9/9/9/9/9/9/9/9 w',
                                            legal=['b2e2'],recent=[]),self.srv.keys)['left']
            except game.UserError:
                return -1
        with ThreadPoolExecutor(max_workers=8) as pool:
            self.assertEqual(sorted(pool.map(turn,range(30))),[-1]*27+[0,1,2])
        self.assertEqual(choose.call_count,3)

if __name__=='__main__':unittest.main()
