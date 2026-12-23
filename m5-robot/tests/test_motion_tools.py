import json
import unittest
from unittest.mock import patch
import panel
from motion_tools import HeadTools, parse_head, reply_with_body, trim_history

class Link:
    def __init__(self):self.sent=[];self.yaw=0;self.pitch=5;self.epoch=0;self.enabled=False;self.bad_read=False;self.ignore_moves=False
    def send(self,line):
        self.sent.append(line)
        if line=='STOP':self.epoch+=1;self.enabled=False
        if line.startswith('HEAD '):
            if not self.ignore_moves:self.yaw,self.pitch=map(int,line.split()[1:])
            self.enabled=True
    def wait(self,prefix,timeout=10):
        if prefix=='HEAD_STATUS':
            raw=-1 if self.bad_read else 500+int(self.yaw*3.2)
            return f'HEAD_STATUS ready=1 enabled={int(self.enabled)} moving=0 raw_yaw={raw} raw_pitch=600 zero_yaw=500 zero_pitch=500 yaw={self.yaw} pitch={self.pitch} stop_epoch={self.epoch}'
        return prefix

class MotionTests(unittest.TestCase):
    def setUp(self):panel.stop_motion.clear();self.link=Link();self.tools=HeadTools(self.link)
    def test_rejects_unbounded_or_injected_arguments(self):
        for args in [{'yaw':26,'pitch':0},{'yaw':True,'pitch':5},{'yaw':0,'pitch':5,'command':'erase'},{'yaw':'0\nSTOP','pitch':5}]:
            self.assertFalse(self.tools.execute('move_head',args)['ok'])
        self.assertFalse(any(s.startswith('HEAD ') for s in self.link.sent))
    def test_returns_measured_pose_after_move(self):
        with patch('motion_tools.time.sleep'):
            r=self.tools.execute('move_head',{'yaw':-20,'pitch':5})
        self.assertTrue(r['reached']);self.assertEqual(r['measured']['yaw_degrees'],-20)
    def test_failed_read_not_reported_as_position(self):
        self.link.bad_read=True
        self.assertFalse(self.tools.execute('get_head_position',{})['ok'])
        with self.assertRaises(ValueError):parse_head('HEAD_STATUS ready=0')
    def test_physical_stop_cancels_later_motion_in_same_turn(self):
        self.link.epoch+=1
        self.assertFalse(self.tools.execute('move_head',{'yaw':10,'pitch':5})['ok'])
        self.assertFalse(self.tools.execute('gesture_head',{'gesture':'nod'})['ok'])
        self.assertFalse(any(s.startswith('HEAD ') for s in self.link.sent))
    def test_panel_stop_prevents_queued_model_move(self):
        panel.stop_motion.set()
        self.assertFalse(self.tools.execute('move_head',{'yaw':10,'pitch':5})['ok'])
        self.assertIn('STOP',self.link.sent)
        self.assertFalse(any(s.startswith('HEAD ') for s in self.link.sent))
    def test_ack_without_actual_movement_is_not_success(self):
        self.link.ignore_moves=True
        with patch('motion_tools.time.sleep'),patch('motion_tools.time.monotonic',side_effect=[0,0,5]):
            r=self.tools.execute('move_head',{'yaw':20,'pitch':5})
        self.assertFalse(r['ok']);self.assertFalse(r['reached']);self.assertIn('STOP',self.link.sent)
    def test_nod_returns_to_start_and_stops_on_failure(self):
        with patch('motion_tools.time.sleep'):
            r=self.tools.execute('gesture_head',{'gesture':'nod'})
        self.assertTrue(r['ok']);self.assertEqual(self.link.pitch,5)
        self.assertEqual([s for s in self.link.sent if s.startswith('HEAD ')],['HEAD 0 15','HEAD 0 5'])
    def test_real_tool_result_is_sent_back_to_model(self):
        class Response:
            def __init__(self,msg):self.msg=msg
            def raise_for_status(self):pass
            def json(self):return {'choices':[{'message':self.msg}]}
        class Client:
            def __init__(self):self.requests=[]
            def post(self,url,headers,json):
                self.requests.append(json)
                if len(self.requests)==1:return Response({'role':'assistant','content':None,'tool_calls':[{'id':'one','type':'function','function':{'name':'move_head','arguments':'{"yaw":-20,"pitch":5}'}}]})
                evidence=__import__('json').loads(json['messages'][-1]['content'])
                assert evidence['measured']['yaw_degrees']==-20
                return Response({'role':'assistant','content':'I am facing left.'})
        client=Client();messages=[{'role':'system','content':'Robot'},{'role':'user','content':'Look left'}]
        with patch('motion_tools.time.sleep'):
            answer=reply_with_body(client,{'base':'http://test','model':'test','key':''},messages,self.link,lambda *a,**k:None)
        self.assertEqual(answer,'I am facing left.');self.assertEqual(messages[-1]['role'],'tool')
    def test_history_keeps_complete_tool_turns(self):
        msgs=[{'role':'system','content':'Robot'}]
        for i in range(8):msgs += [{'role':'user','content':str(i)},{'role':'assistant','tool_calls':[]},{'role':'tool','content':'result'},{'role':'assistant','content':'done'}]
        r=trim_history(msgs);self.assertEqual(r[1]['role'],'user');self.assertEqual(r[1]['content'],'2')
