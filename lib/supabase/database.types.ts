
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "agent_runs": {
                  Row: {
                    "cached_input_tokens": number,"channel": Database["public"]['Enums']["channel_kind"],"cost_microusd": number,"created_at": string,"group_id": string | null,"id": string,"input_tokens": number,"kind": string,"model": string,"output_tokens": number,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cached_input_tokens"?: number,"channel": Database["public"]['Enums']["channel_kind"],"cost_microusd"?: number,"created_at"?: string,"group_id"?: string | null,"id"?: string,"input_tokens"?: number,"kind"?: string,"model": string,"output_tokens"?: number,"user_id"?: string | null
                  }
                  Update: {
                    "cached_input_tokens"?: number,"channel"?: Database["public"]['Enums']["channel_kind"],"cost_microusd"?: number,"created_at"?: string,"group_id"?: string | null,"id"?: string,"input_tokens"?: number,"kind"?: string,"model"?: string,"output_tokens"?: number,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "agent_runs_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"agent_threads": {
                  Row: {
                    "channel": Database["public"]['Enums']["channel_kind"],"group_id": string | null,"last_agent_message": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel": Database["public"]['Enums']["channel_kind"],"group_id"?: string | null,"last_agent_message"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "channel"?: Database["public"]['Enums']["channel_kind"],"group_id"?: string | null,"last_agent_message"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "agent_threads_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"cards_held": {
                  Row: {
                    "created_at": string,"id": string,"product": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"product": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"product"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"channel_identities": {
                  Row: {
                    "channel": Database["public"]['Enums']["channel_kind"],"created_at": string,"external_id": string,"external_name": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel": Database["public"]['Enums']["channel_kind"],"created_at"?: string,"external_id": string,"external_name"?: string | null,"user_id": string
                  }
                  Update: {
                    "channel"?: Database["public"]['Enums']["channel_kind"],"created_at"?: string,"external_id"?: string,"external_name"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"channel_messages_seen": {
                  Row: {
                    "channel": Database["public"]['Enums']["channel_kind"],"message_id": string,"seen_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel": Database["public"]['Enums']["channel_kind"],"message_id": string,"seen_at"?: string
                  }
                  Update: {
                    "channel"?: Database["public"]['Enums']["channel_kind"],"message_id"?: string,"seen_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"group_channels": {
                  Row: {
                    "bound_by": string | null,"channel": Database["public"]['Enums']["channel_kind"],"created_at": string,"external_chat_id": string,"group_id": string,"join_code": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bound_by"?: string | null,"channel": Database["public"]['Enums']["channel_kind"],"created_at"?: string,"external_chat_id": string,"group_id": string,"join_code"?: string
                  }
                  Update: {
                    "bound_by"?: string | null,"channel"?: Database["public"]['Enums']["channel_kind"],"created_at"?: string,"external_chat_id"?: string,"group_id"?: string,"join_code"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_channels_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"group_invites": {
                  Row: {
                    "group_id": string,"token": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "group_id": string,"token"?: string,"updated_at"?: string
                  }
                  Update: {
                    "group_id"?: string,"token"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_invites_group_id_fkey"
      columns: ["group_id"]
isOneToOne: true
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"group_join_requests": {
                  Row: {
                    "created_at": string,"group_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"group_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"group_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_join_requests_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"group_members": {
                  Row: {
                    "group_id": string,"joined_at": string,"role": Database["public"]['Enums']["member_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "group_id": string,"joined_at"?: string,"role"?: Database["public"]['Enums']["member_role"],"user_id": string
                  }
                  Update: {
                    "group_id"?: string,"joined_at"?: string,"role"?: Database["public"]['Enums']["member_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_members_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"group_removals": {
                  Row: {
                    "group_id": string,"removed_at": string,"removed_by": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "group_id": string,"removed_at"?: string,"removed_by"?: string | null,"user_id": string
                  }
                  Update: {
                    "group_id"?: string,"removed_at"?: string,"removed_by"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_removals_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"groups": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"name": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"invitees": {
                  Row: {
                    "added_by": string | null,"confirmed_at": string | null,"created_at": string,"group_id": string,"id": string,"joined_user_id": string | null,"name": string,"phone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_by"?: string | null,"confirmed_at"?: string | null,"created_at"?: string,"group_id": string,"id"?: string,"joined_user_id"?: string | null,"name": string,"phone": string
                  }
                  Update: {
                    "added_by"?: string | null,"confirmed_at"?: string | null,"created_at"?: string,"group_id"?: string,"id"?: string,"joined_user_id"?: string | null,"name"?: string,"phone"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invitees_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"link_tokens": {
                  Row: {
                    "created_at": string,"destination": string,"expires_at": string,"id": string,"token_hash": string,"used_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"destination": string,"expires_at": string,"id"?: string,"token_hash": string,"used_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"destination"?: string,"expires_at"?: string,"id"?: string,"token_hash"?: string,"used_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"loyalty_accounts": {
                  Row: {
                    "as_of": string | null,"balance": number,"created_at": string,"id": string,"program": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "as_of"?: string | null,"balance": number,"created_at"?: string,"id"?: string,"program": string,"user_id": string
                  }
                  Update: {
                    "as_of"?: string | null,"balance"?: number,"created_at"?: string,"id"?: string,"program"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"messaging_opt_outs": {
                  Row: {
                    "created_at": string,"phone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"phone": string
                  }
                  Update: {
                    "created_at"?: string,"phone"?: string
                  }
                  Relationships: [
                    
                  ]
                },"pending_imports": {
                  Row: {
                    "created_at": string,"created_by": string | null,"expires_at": string,"fields": NonNullable<Json>,"group_id": string,"id": string,"trip_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"expires_at"?: string,"fields": NonNullable<Json>,"group_id": string,"id"?: string,"trip_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"expires_at"?: string,"fields"?: NonNullable<Json>,"group_id"?: string,"id"?: string,"trip_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "pending_imports_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pending_imports_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"phone_link_codes": {
                  Row: {
                    "code_hash": string,"created_at": string,"expires_at": string,"group_id": string | null,"used_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code_hash": string,"created_at"?: string,"expires_at": string,"group_id"?: string | null,"used_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "code_hash"?: string,"created_at"?: string,"expires_at"?: string,"group_id"?: string | null,"used_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "phone_link_codes_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"private_shares": {
                  Row: {
                    "created_at": string,"group_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"group_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"group_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "private_shares_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"profile_details": {
                  Row: {
                    "accessibility_note": string | null,"budget_comfort": Database["public"]['Enums']["budget_band"] | null,"citizenship_country": string | null,"phone": string | null,"updated_at": string,"user_id": string,"visa_note": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accessibility_note"?: string | null,"budget_comfort"?: Database["public"]['Enums']["budget_band"] | null,"citizenship_country"?: string | null,"phone"?: string | null,"updated_at"?: string,"user_id": string,"visa_note"?: string | null
                  }
                  Update: {
                    "accessibility_note"?: string | null,"budget_comfort"?: Database["public"]['Enums']["budget_band"] | null,"citizenship_country"?: string | null,"phone"?: string | null,"updated_at"?: string,"user_id"?: string,"visa_note"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"profile_drafts": {
                  Row: {
                    "expires_at": string,"fields": NonNullable<Json>,"group_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "expires_at"?: string,"fields"?: NonNullable<Json>,"group_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "expires_at"?: string,"fields"?: NonNullable<Json>,"group_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profile_drafts_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"profile_private": {
                  Row: {
                    "birth_year": number | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "birth_year"?: number | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "birth_year"?: number | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "activities": (string)[],"birth_day": number | null,"birth_month": number | null,"completed_at": string | null,"created_at": string,"dietary": (string)[],"dietary_note": string | null,"dietary_set": boolean,"display_name": string,"home_airports": (string)[],"pace": Database["public"]['Enums']["pace_pref"] | null,"ski": Database["public"]['Enums']["ski_pref"] | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activities"?: (string)[],"birth_day"?: number | null,"birth_month"?: number | null,"completed_at"?: string | null,"created_at"?: string,"dietary"?: (string)[],"dietary_note"?: string | null,"dietary_set"?: boolean,"display_name"?: string,"home_airports"?: (string)[],"pace"?: Database["public"]['Enums']["pace_pref"] | null,"ski"?: Database["public"]['Enums']["ski_pref"] | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "activities"?: (string)[],"birth_day"?: number | null,"birth_month"?: number | null,"completed_at"?: string | null,"created_at"?: string,"dietary"?: (string)[],"dietary_note"?: string | null,"dietary_set"?: boolean,"display_name"?: string,"home_airports"?: (string)[],"pace"?: Database["public"]['Enums']["pace_pref"] | null,"ski"?: Database["public"]['Enums']["ski_pref"] | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"spend_alerts": {
                  Row: {
                    "cap": string,"created_at": string,"day": string,"group_id": string | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cap": string,"created_at"?: string,"day"?: string,"group_id"?: string | null,"user_id"?: string | null
                  }
                  Update: {
                    "cap"?: string,"created_at"?: string,"day"?: string,"group_id"?: string | null,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "spend_alerts_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"trip_answers": {
                  Row: {
                    "answers": NonNullable<Json>,"trip_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answers"?: NonNullable<Json>,"trip_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "answers"?: NonNullable<Json>,"trip_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_answers_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"trip_booking_codes": {
                  Row: {
                    "booking_id": string,"confirmation_code": string
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_id": string,"confirmation_code": string
                  }
                  Update: {
                    "booking_id"?: string,"confirmation_code"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_booking_codes_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: true
      referencedRelation: "trip_bookings"
      referencedColumns: ["id"]
    }
                  ]
                },"trip_bookings": {
                  Row: {
                    "address": string | null,"bedrooms": number | null,"beds": number | null,"check_in_time": string | null,"check_out_time": string | null,"created_at": string,"created_by": string | null,"currency": string | null,"end_date": string | null,"id": string,"kind": Database["public"]['Enums']["booking_kind"],"max_guests": number | null,"name": string | null,"notes": string | null,"start_date": string | null,"total_cost_minor": number | null,"trip_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"bedrooms"?: number | null,"beds"?: number | null,"check_in_time"?: string | null,"check_out_time"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string | null,"end_date"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["booking_kind"],"max_guests"?: number | null,"name"?: string | null,"notes"?: string | null,"start_date"?: string | null,"total_cost_minor"?: number | null,"trip_id": string
                  }
                  Update: {
                    "address"?: string | null,"bedrooms"?: number | null,"beds"?: number | null,"check_in_time"?: string | null,"check_out_time"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string | null,"end_date"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["booking_kind"],"max_guests"?: number | null,"name"?: string | null,"notes"?: string | null,"start_date"?: string | null,"total_cost_minor"?: number | null,"trip_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_bookings_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"trip_members": {
                  Row: {
                    "covered_by": string | null,"paying_for": Database["public"]['Enums']["paying_for"] | null,"paying_for_names": (string)[],"rsvp": Database["public"]['Enums']["rsvp_status"] | null,"setup_done_at": string | null,"trip_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "covered_by"?: string | null,"paying_for"?: Database["public"]['Enums']["paying_for"] | null,"paying_for_names"?: (string)[],"rsvp"?: Database["public"]['Enums']["rsvp_status"] | null,"setup_done_at"?: string | null,"trip_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "covered_by"?: string | null,"paying_for"?: Database["public"]['Enums']["paying_for"] | null,"paying_for_names"?: (string)[],"rsvp"?: Database["public"]['Enums']["rsvp_status"] | null,"setup_done_at"?: string | null,"trip_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_members_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"trip_questions": {
                  Row: {
                    "allow_other": boolean,"created_at": string,"id": string,"key": string,"kind": string,"options": (string)[],"position": number,"prompt": string,"trip_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allow_other"?: boolean,"created_at"?: string,"id"?: string,"key": string,"kind": string,"options": (string)[],"position": number,"prompt": string,"trip_id": string
                  }
                  Update: {
                    "allow_other"?: boolean,"created_at"?: string,"id"?: string,"key"?: string,"kind"?: string,"options"?: (string)[],"position"?: number,"prompt"?: string,"trip_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_questions_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"trips": {
                  Row: {
                    "budget_currency": string | null,"budget_per_person_minor": number | null,"created_at": string,"created_by": string | null,"destination": string | null,"end_date": string | null,"entry_mode": Database["public"]['Enums']["trip_entry_mode"],"group_id": string,"has_lodging": boolean,"id": string,"international": boolean,"name": string,"needs_flights": boolean,"questions_status": string,"rough_idea": string | null,"start_date": string | null,"status": Database["public"]['Enums']["trip_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "budget_currency"?: string | null,"budget_per_person_minor"?: number | null,"created_at"?: string,"created_by"?: string | null,"destination"?: string | null,"end_date"?: string | null,"entry_mode": Database["public"]['Enums']["trip_entry_mode"],"group_id": string,"has_lodging"?: boolean,"id"?: string,"international"?: boolean,"name": string,"needs_flights"?: boolean,"questions_status"?: string,"rough_idea"?: string | null,"start_date"?: string | null,"status"?: Database["public"]['Enums']["trip_status"],"updated_at"?: string
                  }
                  Update: {
                    "budget_currency"?: string | null,"budget_per_person_minor"?: number | null,"created_at"?: string,"created_by"?: string | null,"destination"?: string | null,"end_date"?: string | null,"entry_mode"?: Database["public"]['Enums']["trip_entry_mode"],"group_id"?: string,"has_lodging"?: boolean,"id"?: string,"international"?: boolean,"name"?: string,"needs_flights"?: boolean,"questions_status"?: string,"rough_idea"?: string | null,"start_date"?: string | null,"status"?: Database["public"]['Enums']["trip_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trips_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "booking_group":
{ Args: { "p_booking_id": string }; Returns: string
                           },
"confirm_import":
{ Args: { "p_booking": Json,"p_confirmation_code": string,"p_group_id": string,"p_pending_id"?: string,"p_trip_end": string,"p_trip_name": string,"p_trip_start": string }; Returns: {
              "booking_id": string,"created_trip": boolean,"trip_id": string
            }[]
                           },
"create_group":
{ Args: { "p_name": string }; Returns: string
                           },
"decide_join_request":
{ Args: { "p_approve": boolean,"p_group_id": string,"p_user_id": string }; Returns: undefined
                           },
"group_texts_off":
{ Args: { "p_group_id": string }; Returns: {
              "user_id": string
            }[]
                           },
"group_usage":
{ Args: { "p_group_id": string }; Returns: {
              "all_month_microusd": number,"calls_today": number,"caps_hit_today": (string)[],"group_month_microusd": number
            }[]
                           },
"groups_blocking_account_deletion":
{ Args: Record<PropertyKey, never>; Returns: {
              "group_id": string,"group_name": string
            }[]
                           },
"invite_preview":
{ Args: { "p_token": string }; Returns: {
              "already_member": boolean,"group_id": string,"group_name": string,"removed": boolean,"requested": boolean
            }[]
                           },
"is_group_member":
{ Args: { "p_group_id": string }; Returns: boolean
                           },
"is_group_organizer":
{ Args: { "p_group_id": string }; Returns: boolean
                           },
"is_organizer_of":
{ Args: { "p_user_id": string }; Returns: boolean
                           },
"join_group":
{ Args: { "p_token": string }; Returns: string
                           },
"keep_alive":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"leave_group":
{ Args: { "p_group_id": string }; Returns: undefined
                           },
"list_join_requests":
{ Args: { "p_group_id": string }; Returns: {
              "created_at": string,"display_name": string,"email": string,"user_id": string
            }[]
                           },
"profile_completion_for_group":
{ Args: { "p_group_id": string }; Returns: {
              "display_name": string,"is_complete": boolean,"role": Database["public"]['Enums']["member_role"],"user_id": string
            }[]
                           },
"profile_is_complete":
{ Args: { "p_user_id": string }; Returns: boolean
                           },
"regenerate_invite":
{ Args: { "p_group_id": string }; Returns: string
                           },
"shares_group_with":
{ Args: { "p_user_id": string }; Returns: boolean
                           },
"shares_private_with_me":
{ Args: { "p_user_id": string }; Returns: boolean
                           },
"trip_group":
{ Args: { "p_trip_id": string }; Returns: string
                           },
"valid_airports":
{ Args: { "codes": (string)[] }; Returns: boolean
                           },
"valid_tags":
{ Args: { "tags": (string)[] }; Returns: boolean
                           }
          }
          Enums: {
            "booking_kind": "lodging"|"car"|"flight"|"activity"|"other","budget_band": "low"|"medium"|"high","channel_kind": "telegram"|"webchat"|"imessage","member_role": "organizer"|"member","pace_pref": "chill"|"balanced"|"packed","paying_for": "self"|"self_plus"|"covered","rsvp_status": "in"|"out"|"maybe","ski_pref": "none"|"ski"|"snowboard"|"both","trip_entry_mode": "new"|"imported","trip_status": "draft"|"dates_locked"|"booked"|"done"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "booking_kind": ["lodging", "car", "flight", "activity", "other"],"budget_band": ["low", "medium", "high"],"channel_kind": ["telegram", "webchat", "imessage"],"member_role": ["organizer", "member"],"pace_pref": ["chill", "balanced", "packed"],"paying_for": ["self", "self_plus", "covered"],"rsvp_status": ["in", "out", "maybe"],"ski_pref": ["none", "ski", "snowboard", "both"],"trip_entry_mode": ["new", "imported"],"trip_status": ["draft", "dates_locked", "booked", "done"]
          }
        }
} as const
