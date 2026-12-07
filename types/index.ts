export interface User {
  id: string;
  name: string;
  email: string;
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  tracks: number;
  image?: string;
}

export interface Album {
  id: string;
  title: string;
  artist: string;
  tracks: number;
  image?: string;
}

export interface Track {
  id: string;
  name: string;
  artist: string;
  /** Seconds */
  duration: number;
  /** Playable audio URL, if any */
  url?: string;
  album?: string;
  image?: string;
}

export interface Artist {
  id: string;
  name: string;
  albums: number;
  image?: string;
}
