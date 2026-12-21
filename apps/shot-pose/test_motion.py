import unittest

import numpy as np
from motion import Unusable, features, length, locate, phase_values


class MotionTest(unittest.TestCase):
    def setUp(self):
        p = np.zeros((51, 17, 3))
        p[:, :, 2] = 0.70
        p[:, [5, 6], 1] = 100
        p[:, [11, 12], 1] = 200
        p[:, 14, 1] = 250
        p[:, 16, :2] = [50, 250]
        p[:, 15, :2] = [-50, 250]
        p[:, 8, :2] = [0, 50]
        p[:, 10, :2] = [50, 50]
        p[:, 9, :2] = [0, 160]
        self.p = p

    def test_measurement_order_and_hand(self):
        torso = length(self.p)
        self.assertEqual(torso, 100)
        self.assertEqual(features(self.p[0], torso, "right"), [0.5, 90.0, 1.0, 90.0])
        self.assertEqual(features(self.p[0], torso, "left")[0], -0.6)
        self.p[0, 10, 2] = 0.699
        self.assertEqual(features(self.p[0], torso, "right"), [None, 90.0, 1.0, None])

    def test_median_visibility_and_bandeja(self):
        rows = [[v, 90, None, 110] for v in [2, 3, 7, 5, 1]]
        self.assertEqual(phase_values(rows, 2, True), [3, 90, None, None])
        rows[2][0] = None
        self.assertIsNone(phase_values(rows, 2)[0])
        self.assertIsNone(phase_values(rows, 0)[0])

    def test_swing_required_and_phases_ordered(self):
        with self.assertRaises(Unusable):
            locate(self.p, 25, "right", "Bandeja", 100)
        self.p[:, 10, 1] -= 80 * np.exp(-(((np.arange(51) - 25) / 5) ** 2))
        phases, _ = locate(self.p, 25, "right", "Bandeja", 100)
        self.assertEqual(len(set(phases)), 5)
        self.assertEqual(phases, sorted(phases))
        self.assertLessEqual(abs(phases[2] - 25), 4)
        self.p[:, 10, 2] = 0
        with self.assertRaises(Unusable):
            locate(self.p, 25, "right", "Bandeja", 100)
