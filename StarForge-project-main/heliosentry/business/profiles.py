"""Version-one profile input. Only name and industry are required."""
from typing import Annotated, Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, UUID4, model_validator

Name = Annotated[str, StringConstraints(min_length=1, max_length=120)]
Note = Annotated[str, StringConstraints(max_length=1000)]
Dependency = Literal["yes", "no", "unknown"]


class Fields(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, allow_inf_nan=False)


class Location(Fields):
    label: Name | None = None
    latitude: float | None = Field(default=None, strict=True, ge=-90, le=90)
    longitude: float | None = Field(default=None, strict=True, ge=-180, le=180)

    @model_validator(mode="after")
    def check_position(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Enter both coordinates or leave both blank.")
        if self.latitude is None and not self.label:
            raise ValueError("Give the location a name or coordinates.")
        return self


class Asset(Fields):
    asset_id: UUID4 = Field(default_factory=uuid4)
    name: Name
    notes: Note | None = None


class Spacecraft(Asset):
    orbit_category: Literal["LEO", "MEO", "GEO", "HEO", "other"] | None = None
    orbital_parameters: Note | None = None
    radiation_sensitivity: Note | None = None


class NetworkInputs(Fields):
    satellite_communications: Dependency | None = None
    gnss_timing: Dependency | None = None
    hf_radio: Dependency | None = None


class AviationInputs(Fields):
    flight_routes: Note | None = None
    operational_categories: Note | None = None
    hf_communications: Dependency | None = None
    gnss_navigation: Dependency | None = None


class SpaceInputs(Fields):
    communication_dependencies: Note | None = None


class GridInputs(Fields):
    transmission_infrastructure: Note | None = None
    transformer_information: Note | None = None
    grid_dependencies: Note | None = None


class CommonProfile(Fields):
    display_name: Name
    description: Note | None = None
    operating_regions: list[Name] = Field(default_factory=list, max_length=60)
    locations: list[Location] = Field(default_factory=list, max_length=50)
    assets: list[Asset] = Field(default_factory=list, max_length=50)
    critical_services: Note | None = None
    critical_infrastructure: Note | None = None
    dependencies: Note | None = None
    primary_concerns: Note | None = None

    @model_validator(mode="after")
    def distinct_assets(self):
        if len({item.asset_id for item in self.assets}) != len(self.assets):
            raise ValueError("Each asset must have its own identifier.")
        return self


class Telecom(CommonProfile):
    industry: Literal["telecommunications"]
    industry_inputs: NetworkInputs = Field(default_factory=NetworkInputs)


class Aviation(CommonProfile):
    industry: Literal["aviation"]
    industry_inputs: AviationInputs = Field(default_factory=AviationInputs)


class Satellites(CommonProfile):
    industry: Literal["satellite_operations"]
    industry_inputs: SpaceInputs = Field(default_factory=SpaceInputs)
    assets: list[Spacecraft] = Field(default_factory=list, max_length=50)


class Power(CommonProfile):
    industry: Literal["power_infrastructure"]
    industry_inputs: GridInputs = Field(default_factory=GridInputs)


Profile = Annotated[Telecom | Aviation | Satellites | Power, Field(discriminator="industry")]


class Update(Fields):
    revision: int = Field(strict=True, ge=1)
    profile: Profile
