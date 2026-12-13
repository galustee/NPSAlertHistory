import sys, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "dataset"))
from export import plain_text, load_checks  # noqa: E402


class PlainText(unittest.TestCase):
    def test_html_to_text(self):
        self.assertEqual(plain_text("<p>Road&nbsp;closed</p><p>Use <b>Hwy 1</b>.</p>"), "Road closed\n\nUse Hwy 1.")

    def test_plain_passthrough(self):
        self.assertEqual(plain_text("  Trail open  "), "Trail open")
        self.assertIsNone(plain_text(None))

    def test_checks_load(self):
        self.assertGreaterEqual(len(load_checks()), 7)


if __name__ == "__main__":
    unittest.main()
