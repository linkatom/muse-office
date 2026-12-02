"""Plan coordinates for the rectangular studio. Both wings open onto the same spine."""
from dataclasses import dataclass

WEST, EAST = -7.02, 12.72
NORTH, HALL_NORTH, HALL_SOUTH, SOUTH = 0, 6.25, 8.95, 13.80
HALL_CENTER = (HALL_NORTH+HALL_SOUTH)/2


@dataclass(frozen=True)
class Bay:
    name: str
    end: float
    paint: str
    trim: str
    floor: str
    door: tuple
    window: tuple  # Offset along the exterior wall, width, sill height, head height.


NORTH_BAYS = (
    Bay('会客厅',-.52,'linen','cedar','oat',(-2.05,-.69),(-3.84,4.85,.80,2.67)),
    Bay('指挥',5.85,'mist','navy','blue',(3.08,5.24),(.99,2.83,.84,2.65)),
    Bay('创作',EAST,'mint','spruce','sage',(6.99,9.06),(10.94,3.12,.80,2.67)),
)
SOUTH_BAYS = (
    Bay('我的办公室',-1.15,'linen','cedar','oat',(-3.15,-1.53),(-4.09,4.71,.84,2.65)),
    Bay('机房',2.94,'ice','graphite','grey',(-.01,1.95),(.89,2.55,1.87,2.66)),
    Bay('技术',EAST,'ice','graphite','grey',(5.28,7.36),(8.58,5.37,.85,2.66)),
)
