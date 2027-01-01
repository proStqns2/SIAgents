export interface MechPreset {
  id: string;
  title: string;
  description: string;
  materialDefault: string;
  code: string;
}

export const MECH_PRESETS: MechPreset[] = [
  {
    id: 'honeycomb-bracket',
    title: 'Équerre nid d’abeilles · 80 × 80 × 5 mm',
    description: 'Plaque paramétrique, quatre percements M5 et alvéoles hexagonales.',
    materialDefault: 'aluminium-6061-t6',
    code: `length = 80; // [40:5:120]
width = 80; // [40:5:120]
thickness = 5; // [2:1:20]
hole_diameter = 5; // [3:0.5:10]
honeycomb = true;
hole_color = "#b8c1cc";

module m5_hole(position) {
  translate([position[0], position[1], -1])
    cylinder(h = thickness + 2, d = hole_diameter, $fn = 48);
}

difference() {
  color(hole_color) cube([length, width, thickness]);
  for (position = [[12, 12], [68, 12], [12, 68], [68, 68]]) m5_hole(position);
  if (honeycomb) {
    for (row = [0:5], col = [0:5]) {
      x = 25 + col * 7 + (row % 2) * 3.5;
      y = 25 + row * 6;
      if (x < length - 20 && y < width - 20)
        translate([x, y, -1]) cylinder(h = thickness + 2, d = 5, $fn = 6);
    }
  }
}`,
  },
  {
    id: 'm12-bolt-nut',
    title: 'Boulon hexagonal M12 × 45 mm + écrou fileté',
    description: 'Tige filetée M12, tête hexagonale et écrou assorti avec BOSL2.',
    materialDefault: 'acier',
    code: `include <BOSL2/std.scad>
include <BOSL2/threading.scad>
diameter = 12; // [6:1:30]
length = 45; // [20:5:100]
head_height = 7; // [4:1:20]
nut_height = 10; // [6:1:25]
thread_pitch = 1.75; // [1:0.25:4]
bolt_color = "#7f8992";
nut_color = "#d6a84f";

union() {
  color(bolt_color) {
    cylinder(h = head_height, d = 19, $fn = 6);
    translate([0, 0, head_height]) threaded_rod(d = diameter, l = length, pitch = thread_pitch);
  }
  translate([0, 0, head_height + length + 3])
    color(nut_color) threaded_nut(nutwidth = 19, id = diameter + 0.3, h = nut_height, pitch = thread_pitch);
}`,
  },
  {
    id: 'threaded-jar',
    title: 'Bocal fileté Ø60 × 70 mm + couvercle',
    description: 'Corps creux, col fileté et couvercle séparé avec filetage interne.',
    materialDefault: 'petg',
    code: `include <BOSL2/std.scad>
include <BOSL2/threading.scad>
diameter = 60; // [40:5:100]
height = 70; // [40:5:120]
wall = 3; // [1.5:0.5:8]
thread_pitch = 3; // [2:0.5:5]
jar_color = "#b9d8d2";
lid_color = "#e7e2d8";

// Corps du bocal, ouvert en haut.
difference() {
  color(jar_color) cylinder(h = height, d = diameter, $fn = 96);
  translate([0, 0, wall]) cylinder(h = height, d = diameter - 2 * wall, $fn = 96);
}
// Col fileté exterior, distinct du corps pour une impression lisible.
translate([diameter + 12, 0, 0]) {
  color(jar_color) threaded_rod(d = diameter - 6, l = 12, pitch = thread_pitch);
  difference() {
    translate([0, 0, 12]) color(lid_color) cylinder(h = 8, d = diameter + 4, $fn = 96);
    translate([0, 0, 11]) threaded_rod(d = diameter - 6, l = 10, pitch = thread_pitch, internal = true);
  }
}`,
  },
  {
    id: 'herringbone-planetary',
    title: 'Train épicycloïdal à chevrons · module 1.5',
    description: 'Soleil 18 dents, trois satellites et couronne 54 dents, engrenages BOSL2.',
    materialDefault: 'acier',
    code: `include <BOSL2/std.scad>
include <BOSL2/gears.scad>
gear_module = 1.5; // [1:0.25:4]
sun_teeth = 18; // [12:2:36]
satellite_count = 3; // [2:1:6]
ring_teeth = 54; // [36:6:72]
gear_thickness = 12; // [6:2:30]
chevron_angle = 20; // [10:5:35]
sun_color = "#d6a84f";
satellite_color = "#9bd3ff";
ring_color = "#7f8992";
satellite_teeth = (ring_teeth - sun_teeth) / 2;
center_distance = gear_dist(mod = gear_module, teeth1 = sun_teeth, teeth2 = satellite_teeth);

color(ring_color) ring_gear(mod = gear_module, teeth = ring_teeth, thickness = gear_thickness, backing = 4, helical = -chevron_angle, herringbone = true);
color(sun_color) spur_gear(mod = gear_module, teeth = sun_teeth, thickness = gear_thickness, helical = chevron_angle, herringbone = true, shaft_diam = 6);
for (index = [0:satellite_count - 1])
  rotate([0, 0, index * 360 / satellite_count])
    translate([center_distance, 0, 0])
      color(satellite_color) spur_gear(mod = gear_module, teeth = satellite_teeth, thickness = gear_thickness, helical = chevron_angle, herringbone = true, shaft_diam = 4);`,
  },
];

export function getMechPreset(id: string): MechPreset | undefined {
  return MECH_PRESETS.find((preset) => preset.id === id);
}
