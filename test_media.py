import unittest

from app import media_range


class MediaRangeTests(unittest.TestCase):
    def test_full_or_partial(self):
        for header, expected in [
            (None, (0, 99)), ('bytes=5-10', (5, 10)),
            ('bytes=50-', (50, 99)), ('bytes=80-120', (80, 99)),
            ('bytes=-20', (80, 99)), ('bytes=-101', (0, 99)),
        ]:
            with self.subTest(header=header):
                self.assertEqual(media_range(header, 100), expected)

    def test_invalid_or_unsatisfiable(self):
        for header in ['bytes=100-', 'bytes=6-4', 'bytes=-0', 'bytes=-',
                       'bytes=0-1,3-4', 'other=1-5', 'bytes=abc']:
            with self.subTest(header=header), self.assertRaises(ValueError):
                media_range(header, 100)

