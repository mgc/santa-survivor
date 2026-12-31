"""A stave cuirass tied onto the elf's coat. Origin at the bottom of the back plate."""
from craft import *


def cuirass():
    b = Clay()
    brass_light, cord, stud = "ffc960", "582922", "da873c"
    # Separate split billets, dark bevels and raised grain under the bindings.
    for side in [-1, 1]:
        for i in range(-2, 3):
            a = -side * i * 0.345
            h = 0.46 - 0.021 * abs(i)
            x, z = i * 0.09, side * (0.221 - 0.016 * i * i)
            tone = ["92401f", "c4692a", "e69647", "b95620", "a64a1e"][i + 2]
            b.box((x, h / 2, z), (0.094 if abs(i) < 2 else 0.107, h, 0.068), tone, 0.011, rot(-a))
            def on_stave(u, y, d=0.035):
                return (x + u * cos(a) - side * d * sin(a), y, z + u * sin(a) + side * d * cos(a))
            for j in [-1, 1]:
                b.tube([on_stave(0.022 * j + sin(i + k * 1.36) * 0.005, h * (k + 1) / 9)
                        for k in range(8)], 0.0032, "ffc47b" if j == 1 else "74351e", 4)
            for y in [0.068, 0.347]:
                b.box((x, y, z + side * (0.042 - i*i * 0.002)),
                      (0.104 if abs(i) < 2 else 0.12, 0.052, 0.031), cord, 0.006, rot(-a))
                b.ball(on_stave(0, y, 0.062), 0.016, brass_light, 7, 5)
        # Glazed fir shield on both faces. A six-pointed brass snowflake.
        b.tube([(0, 0.204, side * z) for z in (0.253, 0.281)], 0.108, brass_light, 8, smooth=False)
        b.tube([(0, 0.204, side * z) for z in (0.28, 0.29)], 0.091, "105550", 8, smooth=False)
        for j in range(6):
            a = tau * j / 6
            b.tube([(r * sin(a), 0.204 + r * cos(a), side * 0.292)
                    for r in (0, 0.077)], 0.009, brass_light, 6)
        b.ball((0, 0.204, side * 0.295), 0.024, "fff5bd", 8, 5)

    # Rope at the waist and two rounded, stave-built shoulder guards.
    for d in [-1, 1]:
        b.tube([(d * 0.202, 0.104, -0.16), (d * 0.225, 0.095, 0),
                (d * 0.202, 0.104, 0.16)], 0.026, cord, 8, curve=3)
        b.tube([(d * 0.136, 0.318, -0.20), (d * 0.189, 0.465, -0.123),
                (d * 0.194, 0.497, 0), (d * 0.189, 0.465, 0.123),
                (d * 0.136, 0.318, 0.20)], 0.041, cord, 8, curve=3)
        for j in range(2):
            b.box((d * (0.247 + j * 0.031), 0.467 - 0.055 * j, 0.011),
                  (0.159, 0.065, 0.306), "c17434" if j else "e89845", 0.019, rot(-d * 0.32, "Z"))
            for z in (-0.109, 0.109):
                b.ball((d * (0.326 + j * 0.031), 0.442 - j * 0.055, z),
                       0.019, brass_light if j else stud, 8, 5)
    b.build("WoodArmor")
