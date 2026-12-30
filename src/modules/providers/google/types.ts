// The subset of the Places API (New) Text Search response this app requests.
// Reference: https://developers.google.com/maps/documentation/places/web-service/text-search

export type LocalizedText = { text: string; languageCode?: string };

export type AddressComponent = { longText: string; shortText?: string; types: string[] };

export type PlaceResult = {
  id: string;
  displayName?: LocalizedText;
  formattedAddress?: string;
  addressComponents?: AddressComponent[];
  types?: string[];
  primaryType?: string;
  primaryTypeDisplayName?: LocalizedText;
  businessStatus?: "OPERATIONAL" | "CLOSED_TEMPORARILY" | "CLOSED_PERMANENTLY" | string;
  websiteUri?: string;
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  rating?: number;
  userRatingCount?: number;
  /** At most 5, sorted by relevance (not by date). */
  reviews?: { publishTime?: string }[];
};

export type PlacesResponse = { places?: PlaceResult[]; nextPageToken?: string };
