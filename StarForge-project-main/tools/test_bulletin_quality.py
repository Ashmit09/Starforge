import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace as Obj
from unittest.mock import Mock

from tools.bulletin_quality import prepare, remote, SOURCE


class BulletinTest(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        item = dict(product="TEST", title="Test", issued="2025-01-01T00:00:00Z", message="Original")
        data = dict(meta=dict(url=SOURCE), items=[item,item,dict(item,issued="2025-01-02T00:00:00Z")])
        self.state = prepare(data,self.folder)
        self.client = Mock()
        self.state["dataset"] = "input"

    def test_identity(self):
        self.assertEqual(self.state["unique"],2)
        self.assertIn("Original",json.loads((self.folder/"source.jsonl").read_text().splitlines()[0])["context"])

    def test_over_budget(self):
        d = self.client.datasets
        d.adapt.return_value = Obj(estimated_credits_consumed=3)
        with self.assertRaises(ValueError):
            remote(self.client,"start",self.state,self.folder,2)
        self.assertEqual(d.adapt.call_count,1)
        self.assertTrue(d.adapt.call_args.kwargs["estimate"])

    def test_collect(self):
        d = self.client.datasets
        self.state["output"] = "out"
        d.get_status.return_value = Obj(status="succeeded")
        d.get_evaluation.return_value = Obj(dataset_id="out",status="succeeded",quality=Obj(score_before=5,score_after=4))
        remote(self.client,"collect",self.state,self.folder,None)
        self.assertEqual(self.state["scores"],[5,4])
